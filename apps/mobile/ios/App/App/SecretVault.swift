import CommonCrypto
import CryptoKit
import Foundation
import LocalAuthentication
import Security

enum VaultError: Error {
    case passwordNotSet
    case passwordRequired
    case authorizationRequired
    case attemptsLocked(retryInMs: Int)
    case biometryCancelled(String)
    case biometryInvalidated
    case sealedEntriesWithoutKey
    case notSaved(String)
    case keychain(OSStatus)
    case invalidKey
}

/// Generic-password items of the app, addressed by account name only, the
/// way earlier versions wrote them.
enum KeychainItems {
    static func read(_ account: String) throws -> Data? {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrAccount: account,
            kSecReturnData: true,
            kSecMatchLimit: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            return nil
        }
        guard status == errSecSuccess, let data = result as? Data else {
            throw VaultError.keychain(status)
        }
        return data
    }

    static func write(_ account: String, _ data: Data) throws {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrAccount: account
        ]
        var status = SecItemUpdate(query as CFDictionary, [kSecValueData: data] as CFDictionary)
        if status == errSecItemNotFound {
            var add = query
            add[kSecValueData] = data
            add[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            status = SecItemAdd(add as CFDictionary, nil)
        }
        guard status == errSecSuccess else {
            throw VaultError.keychain(status)
        }
    }

    static func remove(_ account: String) throws {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrAccount: account
        ]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw VaultError.keychain(status)
        }
    }

    static func removeAll() throws {
        let status = SecItemDelete([kSecClass: kSecClassGenericPassword] as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw VaultError.keychain(status)
        }
    }

    static func accounts() throws -> [String] {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecReturnAttributes: true,
            kSecMatchLimit: kSecMatchLimitAll
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            return []
        }
        guard status == errSecSuccess, let items = result as? [[String: Any]] else {
            throw VaultError.keychain(status)
        }
        return items.compactMap { $0[kSecAttrAccount as String] as? String }
    }
}

/// What the JS side calls an operation scope; one check allows one of them.
struct VaultScope {
    let id: String

    static let settings = VaultScope(id: "settings")

    static func from(_ value: [String: Any]?) -> VaultScope {
        guard let value = value, let operation = value["operation"] as? String else {
            return .settings
        }
        if ["get", "set", "remove"].contains(operation),
           let key = value["key"] as? String, !key.isEmpty {
            return VaultScope(id: "\(operation):\(key)")
        }
        if operation == "clear" {
            return VaultScope(id: "clear")
        }
        return .settings
    }
}

/// Wallet secrets in the keychain are sealed with a random master key. The
/// master key is stored sealed twice: once with a key that needs both the
/// PIN and an ECDH step inside the Secure Enclave, and, when biometry is on,
/// once with a Secure Enclave key that opens only after a biometry check.
/// A copy of the keychain alone therefore opens nothing, and the PIN cannot
/// be guessed away from the device.
final class SecretVault {
    static let shared = SecretVault()

    static let secretPrefix = "Wallet-"
    private static let plainValuePrefix = "Wallet-chain::"
    private static let stateAccount = "Vault-state"
    private static let attemptsAccount = "Vault-attempts"
    private static let sealedPrefix = "tkv1:"

    private static let authorizationTtl: TimeInterval = 30
    private static let freeAttempts = 5
    private static let maxDelayMs = 60_000
    private static let pinRounds: UInt32 = 100_000

    private struct BiometryRecord: Codable {
        var key: Data
        var ephemeralPublicKey: Data
        var sealedKey: Data
        var domainState: Data?
    }

    private struct State: Codable {
        var version = 1
        var salt: Data
        var deviceKey: Data
        var deviceKeyInEnclave: Bool
        var pinSealedKey: Data
        var biometry: BiometryRecord?
    }

    private struct Attempts: Codable {
        var failed = 0
        var lockedUntil: Double = 0
    }

    private struct Grant {
        let scope: String
        let key: SymmetricKey
        let expiresAt: Date
    }

    /// Every operation runs here, one at a time: two overlapping ones could
    /// each create a master key and seal entries with the one not kept.
    private let queue = DispatchQueue(label: "com.tonkeeper.secret-vault")
    private var grants: [Grant] = []

    // MARK: Accounts

    static func isSecretAccount(_ account: String) -> Bool {
        account.hasPrefix(secretPrefix) && !account.hasPrefix(plainValuePrefix)
    }

    static func isVaultAccount(_ account: String) -> Bool {
        account == stateAccount || account == attemptsAccount
    }

    private static func secretAccount(_ key: String) throws -> String {
        guard !key.isEmpty else { throw VaultError.invalidKey }
        let account = secretPrefix + key
        guard isSecretAccount(account) else { throw VaultError.invalidKey }
        return account
    }

    private static func isSealed(_ data: Data) -> Bool {
        data.starts(with: Data(sealedPrefix.utf8))
    }

    // MARK: Public operations

    struct Status {
        let isProtected: Bool
        let biometry: Bool
        let entries: Int
        let pendingEntries: Int
    }

    func status() throws -> Status {
        try queue.sync {
            let state = try loadState()
            let entries = try secretEntries()
            return Status(
                isProtected: state != nil,
                biometry: state.map { canOpenWithBiometry($0) } ?? false,
                entries: entries.count,
                pendingEntries: entries.filter { !Self.isSealed($0.value) }.count
            )
        }
    }

    /// Checks the PIN. Without a vault, `legacyHash` is the unsalted SHA-256
    /// hex that earlier versions kept; a match creates the vault from the PIN.
    /// Returns whether the PIN was right and whether a vault exists after it.
    func unlock(
        pin: String,
        scope: VaultScope,
        legacyHash: String?,
        biometry: Bool
    ) throws -> (valid: Bool, isProtected: Bool) {
        try queue.sync {
            try checkAttemptsLock()

            if let state = try loadState() {
                guard let key = try openWithPin(state, pin: pin) else {
                    try recordFailedAttempt()
                    return (false, true)
                }
                try resetAttempts()
                var current = state
                syncBiometry(&current, key: key, enabled: biometry)
                sealPendingEntries(key)
                grant(scope, key)
                return (true, true)
            }

            guard let legacyHash = legacyHash, !legacyHash.isEmpty else {
                throw VaultError.passwordNotSet
            }
            guard Self.sha256Hex(pin) == legacyHash.lowercased() else {
                try recordFailedAttempt()
                return (false, false)
            }
            try resetAttempts()
            // The PIN is right whether or not the vault can be created now;
            // without one the entries stay as they are until the next check.
            do {
                let key = try createVault(pin: pin, biometry: biometry)
                grant(scope, key)
                return (true, true)
            } catch {
                NSLog("[VAULT] Failed to create the vault: \(error)")
                return (true, false)
            }
        }
    }

    /// Without a vault this creates one. With a vault it seals the master
    /// key with the new PIN, which needs a fresh check.
    func setPassword(pin: String, biometry: Bool) throws {
        try queue.sync {
            guard !pin.isEmpty else { throw VaultError.invalidKey }
            guard var state = try loadState() else {
                let key = try createVault(pin: pin, biometry: biometry)
                grant(.settings, key)
                return
            }
            guard let key = takeGrant(.settings) else {
                throw VaultError.authorizationRequired
            }
            let salt = Self.randomBytes(16)
            let sealedKey = try sealVerified(
                key.rawData,
                with: try pinKey(state, pin: pin, salt: salt)
            )
            state.salt = salt
            state.pinSealedKey = sealedKey
            try saveState(state)
            guard try openWithPin(state, pin: pin) != nil else {
                throw VaultError.notSaved("The new PIN does not open the vault")
            }
            try resetAttempts()
        }
    }

    /// Shows the biometry prompt. With a biometry record the check opens the
    /// master key and allows `scope`; without one it only proves the sensor
    /// works and allows nothing.
    func unlockWithBiometry(
        reason: String,
        scope: VaultScope,
        completion: @escaping (Result<Void, Error>) -> Void
    ) {
        let context = LAContext()
        context.touchIDAuthenticationAllowableReuseDuration = 0
        context.evaluatePolicy(
            .deviceOwnerAuthenticationWithBiometrics,
            localizedReason: reason
        ) { success, error in
            guard success else {
                completion(.failure(VaultError.biometryCancelled(
                    error?.localizedDescription ?? "Biometry check failed"
                )))
                return
            }
            self.queue.async {
                do {
                    guard var state = try self.loadState(), let record = state.biometry else {
                        completion(.success(()))
                        return
                    }
                    guard let key = try? self.openWithBiometry(state, record, context: context) else {
                        state.biometry = nil
                        try? self.saveState(state)
                        completion(.failure(VaultError.biometryInvalidated))
                        return
                    }
                    self.sealPendingEntries(key)
                    self.grant(scope, key)
                    completion(.success(()))
                } catch {
                    completion(.failure(error))
                }
            }
        }
    }

    func enableBiometry() throws {
        try queue.sync {
            guard var state = try loadState() else {
                // The record is made with the vault, from the stored choice.
                return
            }
            guard let key = takeGrant(.settings) else {
                throw VaultError.authorizationRequired
            }
            state.biometry = try makeBiometryRecord(key, deviceKeyInEnclave: state.deviceKeyInEnclave)
            try saveState(state)
        }
    }

    func disableBiometry() throws {
        try queue.sync {
            guard var state = try loadState(), state.biometry != nil else { return }
            state.biometry = nil
            try saveState(state)
        }
    }

    /// Writes one secret. While no vault exists it is stored as given, unless
    /// `requireVault` says a password must come first.
    func storeSecret(key: String, value: String, requireVault: Bool) throws {
        try queue.sync {
            let account = try Self.secretAccount(key)
            let plain = Data(value.utf8)
            guard try loadState() != nil else {
                if requireVault {
                    throw VaultError.passwordRequired
                }
                try KeychainItems.write(account, plain)
                return
            }
            let previous = try KeychainItems.read(account)
            // An entry that does not exist yet can neither read nor replace a
            // stored secret, so any fresh check covers it.
            guard let masterKey = takeGrant(VaultScope(id: "set:\(key)"))
                ?? (previous == nil ? takeGrant(.settings) : nil) else {
                throw VaultError.authorizationRequired
            }
            let sealed = try sealSecret(plain, account: account, key: masterKey)
            try KeychainItems.write(account, sealed)
            if try KeychainItems.read(account) == sealed {
                return
            }
            if let previous = previous {
                try? KeychainItems.write(account, previous)
            } else {
                try? KeychainItems.remove(account)
            }
            throw VaultError.notSaved("Keychain entry was not stored")
        }
    }

    func readSecret(key: String) throws -> String? {
        try queue.sync {
            let account = try Self.secretAccount(key)
            let state = try loadState()
            let masterKey = takeGrant(VaultScope(id: "get:\(key)"))
            if state != nil && masterKey == nil {
                throw VaultError.authorizationRequired
            }
            guard let stored = try KeychainItems.read(account) else {
                return nil
            }
            guard Self.isSealed(stored) else {
                return String(data: stored, encoding: .utf8)
            }
            guard let masterKey = masterKey else {
                throw VaultError.authorizationRequired
            }
            let opened = try openSecret(stored, account: account, key: masterKey)
            return String(data: opened, encoding: .utf8)
        }
    }

    func removeSecret(key: String) throws {
        try queue.sync {
            let account = try Self.secretAccount(key)
            if try loadState() != nil && takeGrant(VaultScope(id: "remove:\(key)")) == nil {
                throw VaultError.authorizationRequired
            }
            try KeychainItems.remove(account)
        }
    }

    /// Wiping needs no check: it reveals nothing, and it is the way out for a
    /// user who forgot the PIN.
    func clear() throws {
        try queue.sync {
            grants = []
            try KeychainItems.removeAll()
        }
    }

    /// The vault is the only way to open sealed entries, so it is removed
    /// only once no secret is left. Returns whether nothing is left.
    func reset() throws -> Bool {
        try queue.sync {
            guard try secretEntries().isEmpty else {
                return false
            }
            try KeychainItems.remove(Self.stateAccount)
            try KeychainItems.remove(Self.attemptsAccount)
            grants = []
            return true
        }
    }

    // MARK: Plain values

    /// Values that are not secrets: reads need no check. Secret and vault
    /// items are refused, so this path cannot go around the vault.
    static func checkPlainAccount(_ account: String) throws {
        if isSecretAccount(account) || isVaultAccount(account) {
            throw VaultError.invalidKey
        }
    }

    // MARK: Vault

    private func loadState() throws -> State? {
        guard let data = try KeychainItems.read(Self.stateAccount) else { return nil }
        return try JSONDecoder().decode(State.self, from: data)
    }

    private func saveState(_ state: State) throws {
        let data = try JSONEncoder().encode(state)
        try KeychainItems.write(Self.stateAccount, data)
        guard try KeychainItems.read(Self.stateAccount) == data else {
            throw VaultError.notSaved("Vault state was not stored")
        }
    }

    private func createVault(pin: String, biometry: Bool) throws -> SymmetricKey {
        let entries = try secretEntries()
        if entries.contains(where: { Self.isSealed($0.value) }) {
            throw VaultError.sealedEntriesWithoutKey
        }
        let key = SymmetricKey(size: .bits256)
        let device = try Self.newDeviceKey()
        let salt = Self.randomBytes(16)
        var state = State(
            salt: salt,
            deviceKey: device.data,
            deviceKeyInEnclave: device.inEnclave,
            pinSealedKey: Data()
        )
        state.pinSealedKey = try sealVerified(key.rawData, with: try pinKey(state, pin: pin, salt: salt))
        if biometry {
            state.biometry = try? makeBiometryRecord(key, deviceKeyInEnclave: device.inEnclave)
        }
        // Nothing is sealed with the key before the record that opens it is
        // stored and shown to open with the PIN.
        try saveState(state)
        guard try openWithPin(state, pin: pin)?.rawData == key.rawData else {
            try? KeychainItems.remove(Self.stateAccount)
            throw VaultError.notSaved("The vault does not open with its PIN")
        }
        sealPendingEntries(key)
        return key
    }

    /// Returns nil only when the PIN is wrong; other failures throw and do
    /// not count as an attempt.
    private func openWithPin(_ state: State, pin: String) throws -> SymmetricKey? {
        let wrapKey = try pinKey(state, pin: pin, salt: state.salt)
        do {
            let box = try AES.GCM.SealedBox(combined: state.pinSealedKey)
            return SymmetricKey(data: try AES.GCM.open(box, using: wrapKey))
        } catch CryptoKitError.authenticationFailure {
            return nil
        }
    }

    /// The PIN alone gives only a public point; the key it wraps comes from
    /// ECDH with the device key, which the Secure Enclave never releases.
    private func pinKey(_ state: State, pin: String, salt: Data) throws -> SymmetricKey {
        let stretched = Self.pbkdf2(pin, salt: salt, rounds: Self.pinRounds)
        var pinPoint: P256.KeyAgreement.PublicKey?
        for counter in 0..<16 where pinPoint == nil {
            let seed = HKDF<SHA256>.deriveKey(
                inputKeyMaterial: SymmetricKey(data: stretched),
                salt: salt,
                info: Data("tk-vault-pin-\(counter)".utf8),
                outputByteCount: 32
            )
            pinPoint = try? P256.KeyAgreement.PrivateKey(rawRepresentation: seed.rawData).publicKey
        }
        guard let point = pinPoint else { throw VaultError.invalidKey }

        let shared: SharedSecret
        if state.deviceKeyInEnclave {
            let device = try SecureEnclave.P256.KeyAgreement.PrivateKey(dataRepresentation: state.deviceKey)
            shared = try device.sharedSecretFromKeyAgreement(with: point)
        } else {
            let device = try P256.KeyAgreement.PrivateKey(rawRepresentation: state.deviceKey)
            shared = try device.sharedSecretFromKeyAgreement(with: point)
        }
        return shared.hkdfDerivedSymmetricKey(
            using: SHA256.self,
            salt: salt,
            sharedInfo: Data("tk-vault-pin-key".utf8),
            outputByteCount: 32
        )
    }

    private static func newDeviceKey() throws -> (data: Data, inEnclave: Bool) {
        if SecureEnclave.isAvailable {
            var error: Unmanaged<CFError>?
            guard let access = SecAccessControlCreateWithFlags(
                nil,
                kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                .privateKeyUsage,
                &error
            ) else {
                throw error!.takeRetainedValue() as Error
            }
            let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: access)
            return (key.dataRepresentation, true)
        }
        #if targetEnvironment(simulator)
        return (P256.KeyAgreement.PrivateKey().rawRepresentation, false)
        #else
        throw VaultError.notSaved("Secure Enclave is not available")
        #endif
    }

    // MARK: Biometry

    private static func biometryDomainState() -> Data? {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else {
            return nil
        }
        if #available(iOS 18.0, *) {
            return context.domainState.biometry.stateHash
        }
        return context.evaluatedPolicyDomainState
    }

    /// A record made before the enrolled fingers or faces changed opens
    /// nothing; the domain state tells that without a prompt.
    private func canOpenWithBiometry(_ state: State) -> Bool {
        guard let record = state.biometry else { return false }
        return record.domainState != nil && record.domainState == Self.biometryDomainState()
    }

    private func makeBiometryRecord(_ key: SymmetricKey, deviceKeyInEnclave: Bool) throws -> BiometryRecord {
        let keyData: Data
        let publicKey: P256.KeyAgreement.PublicKey
        if deviceKeyInEnclave {
            var error: Unmanaged<CFError>?
            guard let access = SecAccessControlCreateWithFlags(
                nil,
                kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                [.privateKeyUsage, .biometryCurrentSet],
                &error
            ) else {
                throw error!.takeRetainedValue() as Error
            }
            let enclaveKey = try SecureEnclave.P256.KeyAgreement.PrivateKey(accessControl: access)
            keyData = enclaveKey.dataRepresentation
            publicKey = enclaveKey.publicKey
        } else {
            let softwareKey = P256.KeyAgreement.PrivateKey()
            keyData = softwareKey.rawRepresentation
            publicKey = softwareKey.publicKey
        }
        let ephemeral = P256.KeyAgreement.PrivateKey()
        let wrapKey = Self.biometryWrapKey(try ephemeral.sharedSecretFromKeyAgreement(with: publicKey))
        return BiometryRecord(
            key: keyData,
            ephemeralPublicKey: ephemeral.publicKey.rawRepresentation,
            sealedKey: try sealVerified(key.rawData, with: wrapKey),
            domainState: Self.biometryDomainState()
        )
    }

    private func openWithBiometry(
        _ state: State,
        _ record: BiometryRecord,
        context: LAContext
    ) throws -> SymmetricKey {
        let ephemeral = try P256.KeyAgreement.PublicKey(rawRepresentation: record.ephemeralPublicKey)
        let shared: SharedSecret
        if state.deviceKeyInEnclave {
            let key = try SecureEnclave.P256.KeyAgreement.PrivateKey(
                dataRepresentation: record.key,
                authenticationContext: context
            )
            shared = try key.sharedSecretFromKeyAgreement(with: ephemeral)
        } else {
            let key = try P256.KeyAgreement.PrivateKey(rawRepresentation: record.key)
            shared = try key.sharedSecretFromKeyAgreement(with: ephemeral)
        }
        let box = try AES.GCM.SealedBox(combined: record.sealedKey)
        return SymmetricKey(data: try AES.GCM.open(box, using: Self.biometryWrapKey(shared)))
    }

    private static func biometryWrapKey(_ shared: SharedSecret) -> SymmetricKey {
        shared.hkdfDerivedSymmetricKey(
            using: SHA256.self,
            salt: Data(),
            sharedInfo: Data("tk-vault-biometry-key".utf8),
            outputByteCount: 32
        )
    }

    /// Runs after a PIN check, so biometry works again after the enrolled
    /// biometry changed, and the stored record follows the user's choice.
    private func syncBiometry(_ state: inout State, key: SymmetricKey, enabled: Bool) {
        let changed: Bool
        if !enabled {
            changed = state.biometry != nil
            state.biometry = nil
        } else if !canOpenWithBiometry(state) && Self.biometryDomainState() != nil {
            state.biometry = try? makeBiometryRecord(key, deviceKeyInEnclave: state.deviceKeyInEnclave)
            changed = true
        } else {
            changed = false
        }
        if changed {
            do {
                try saveState(state)
            } catch {
                NSLog("[VAULT] Failed to update the biometry record: \(error)")
            }
        }
    }

    // MARK: Secrets

    private func secretEntries() throws -> [(account: String, value: Data)] {
        try KeychainItems.accounts()
            .filter(Self.isSecretAccount)
            .compactMap { account in
                guard let value = try KeychainItems.read(account) else { return nil }
                return (account, value)
            }
    }

    private func sealSecret(_ plain: Data, account: String, key: SymmetricKey) throws -> Data {
        let box = try AES.GCM.seal(plain, using: key, authenticating: Data(account.utf8))
        guard let combined = box.combined else { throw VaultError.notSaved("Seal failed") }
        let sealed = Data(Self.sealedPrefix.utf8) + combined
        guard try openSecret(sealed, account: account, key: key) == plain else {
            throw VaultError.notSaved("Sealed value does not open")
        }
        return sealed
    }

    private func openSecret(_ sealed: Data, account: String, key: SymmetricKey) throws -> Data {
        let combined = sealed.dropFirst(Self.sealedPrefix.utf8.count)
        let box = try AES.GCM.SealedBox(combined: Data(combined))
        return try AES.GCM.open(box, using: key, authenticating: Data(account.utf8))
    }

    /// Seals every entry that earlier versions stored as plain text. Each one
    /// is replaced in a single write after its sealed form is shown to open,
    /// so an interrupted run leaves every entry readable and the next check
    /// picks up the rest.
    private func sealPendingEntries(_ key: SymmetricKey) {
        let entries: [(account: String, value: Data)]
        do {
            entries = try secretEntries()
        } catch {
            NSLog("[VAULT] Failed to list keychain entries: \(error)")
            return
        }
        for (account, value) in entries where !Self.isSealed(value) {
            do {
                let sealed = try sealSecret(value, account: account, key: key)
                try KeychainItems.write(account, sealed)
                if try KeychainItems.read(account) != sealed {
                    try KeychainItems.write(account, value)
                    throw VaultError.notSaved("Sealed value was not stored")
                }
            } catch {
                NSLog("[VAULT] Failed to seal keychain entry \"\(account)\": \(error)")
            }
        }
    }

    // MARK: Grants

    private func grant(_ scope: VaultScope, _ key: SymmetricKey) {
        dropExpiredGrants()
        grants.append(Grant(
            scope: scope.id,
            key: key,
            expiresAt: Date().addingTimeInterval(Self.authorizationTtl)
        ))
    }

    private func takeGrant(_ scope: VaultScope) -> SymmetricKey? {
        dropExpiredGrants()
        guard let index = grants.firstIndex(where: { $0.scope == scope.id }) else { return nil }
        return grants.remove(at: index).key
    }

    private func dropExpiredGrants() {
        let now = Date()
        grants.removeAll { $0.expiresAt <= now }
    }

    // MARK: Attempts

    private func loadAttempts() throws -> Attempts {
        guard let data = try KeychainItems.read(Self.attemptsAccount) else { return Attempts() }
        return (try? JSONDecoder().decode(Attempts.self, from: data)) ?? Attempts()
    }

    private func checkAttemptsLock() throws {
        let remaining = try loadAttempts().lockedUntil - Date().timeIntervalSince1970
        if remaining > 0 {
            throw VaultError.attemptsLocked(retryInMs: Int((remaining * 1000).rounded(.up)))
        }
    }

    private func recordFailedAttempt() throws {
        var attempts = try loadAttempts()
        attempts.failed += 1
        if attempts.failed >= Self.freeAttempts {
            let exponent = min(attempts.failed - Self.freeAttempts, 16)
            let delayMs = min(1000 * (1 << exponent), Self.maxDelayMs)
            attempts.lockedUntil = Date().timeIntervalSince1970 + Double(delayMs) / 1000
        }
        try KeychainItems.write(Self.attemptsAccount, try JSONEncoder().encode(attempts))
    }

    private func resetAttempts() throws {
        try KeychainItems.remove(Self.attemptsAccount)
    }

    // MARK: Primitives

    private func sealVerified(_ value: Data, with key: SymmetricKey) throws -> Data {
        guard let combined = try AES.GCM.seal(value, using: key).combined else {
            throw VaultError.notSaved("Seal failed")
        }
        guard try AES.GCM.open(AES.GCM.SealedBox(combined: combined), using: key) == value else {
            throw VaultError.notSaved("Sealed value does not open")
        }
        return combined
    }

    private static func randomBytes(_ count: Int) -> Data {
        var bytes = [UInt8](repeating: 0, count: count)
        let status = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        precondition(status == errSecSuccess, "SecRandomCopyBytes failed")
        return Data(bytes)
    }

    private static func pbkdf2(_ password: String, salt: Data, rounds: UInt32) -> Data {
        let passwordBytes = Array(password.utf8)
        var derived = [UInt8](repeating: 0, count: 32)
        let status = salt.withUnsafeBytes { saltBuffer in
            CCKeyDerivationPBKDF(
                CCPBKDFAlgorithm(kCCPBKDF2),
                password,
                passwordBytes.count,
                saltBuffer.bindMemory(to: UInt8.self).baseAddress,
                salt.count,
                CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
                rounds,
                &derived,
                derived.count
            )
        }
        precondition(status == kCCSuccess, "PBKDF2 failed")
        return Data(derived)
    }

    private static func sha256Hex(_ value: String) -> String {
        SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

private extension SymmetricKey {
    var rawData: Data {
        withUnsafeBytes { Data($0) }
    }
}
