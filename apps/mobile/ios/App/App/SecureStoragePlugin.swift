import Capacitor
import Security

@objc public class SecureStoragePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecureStoragePlugin"
    public let jsName = "SecureStorage"

    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "storeData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearStorage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vaultStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlockWithBiometry", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPassword", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBiometry", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetVault", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "storeSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeSecret", returnType: CAPPluginReturnPromise)
    ]

    private let vault = SecretVault.shared

    // MARK: Plain values

    @objc func storeData(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let data = call.getString("data") else {
            call.reject("Missing required parameters")
            return
        }
        run(call) {
            try SecretVault.checkPlainAccount(id)
            try KeychainItems.write(id, Data(data.utf8))
            return nil
        }
    }

    @objc func getData(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing required parameter: id")
            return
        }
        run(call) {
            try SecretVault.checkPlainAccount(id)
            guard let data = try KeychainItems.read(id), let value = String(data: data, encoding: .utf8) else {
                throw VaultError.keychain(errSecItemNotFound)
            }
            return ["data": value]
        }
    }

    @objc func removeData(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing required parameter: id")
            return
        }
        run(call) {
            try SecretVault.checkPlainAccount(id)
            try KeychainItems.remove(id)
            return nil
        }
    }

    @objc func clearStorage(_ call: CAPPluginCall) {
        run(call) {
            try self.vault.clear()
            return nil
        }
    }

    // MARK: Vault

    @objc func vaultStatus(_ call: CAPPluginCall) {
        run(call) {
            let status = try self.vault.status()
            return [
                "protected": status.isProtected,
                "biometry": status.biometry,
                "entries": status.entries,
                "pendingEntries": status.pendingEntries
            ]
        }
    }

    @objc func unlock(_ call: CAPPluginCall) {
        guard let pin = call.getString("pin") else {
            call.reject("Missing required parameter: pin")
            return
        }
        run(call) {
            let result = try self.vault.unlock(
                pin: pin,
                scope: VaultScope.from(call.getObject("scope")),
                legacyHash: call.getString("legacyHash"),
                biometry: call.getBool("biometry") ?? false
            )
            return ["valid": result.valid, "protected": result.isProtected]
        }
    }

    @objc func unlockWithBiometry(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Access requires authentication"
        vault.unlockWithBiometry(reason: reason, scope: VaultScope.from(call.getObject("scope"))) { result in
            switch result {
            case .success:
                call.resolve()
            case .failure(let error):
                self.reject(call, error)
            }
        }
    }

    @objc func setPassword(_ call: CAPPluginCall) {
        guard let pin = call.getString("pin") else {
            call.reject("Missing required parameter: pin")
            return
        }
        run(call) {
            try self.vault.setPassword(pin: pin, biometry: call.getBool("biometry") ?? false)
            return nil
        }
    }

    @objc func setBiometry(_ call: CAPPluginCall) {
        run(call) {
            if call.getBool("enabled") == true {
                try self.vault.enableBiometry()
            } else {
                try self.vault.disableBiometry()
            }
            return nil
        }
    }

    @objc func resetVault(_ call: CAPPluginCall) {
        run(call) {
            ["reset": try self.vault.reset()]
        }
    }

    // MARK: Secrets

    @objc func storeSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            call.reject("Missing required parameters")
            return
        }
        run(call) {
            try self.vault.storeSecret(
                key: key,
                value: value,
                requireVault: call.getBool("requireVault") ?? false
            )
            return nil
        }
    }

    @objc func getSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Missing required parameter: key")
            return
        }
        run(call) {
            guard let value = try self.vault.readSecret(key: key) else {
                return [:]
            }
            return ["value": value]
        }
    }

    @objc func removeSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else {
            call.reject("Missing required parameter: key")
            return
        }
        run(call) {
            try self.vault.removeSecret(key: key)
            return nil
        }
    }

    // MARK: Results

    private func run(_ call: CAPPluginCall, _ operation: () throws -> [String: Any]?) {
        do {
            if let result = try operation() {
                call.resolve(result)
            } else {
                call.resolve()
            }
        } catch {
            reject(call, error)
        }
    }

    /// The codes are matched by the JS side; the messages are for logs only.
    private func reject(_ call: CAPPluginCall, _ error: Error) {
        switch error {
        case VaultError.passwordNotSet:
            call.reject("Password is not set", "PASSWORD_NOT_SET")
        case VaultError.passwordRequired:
            call.reject("Password required", "PASSWORD_REQUIRED")
        case VaultError.authorizationRequired:
            call.reject("Authorization required", "AUTHORIZATION_REQUIRED")
        case VaultError.attemptsLocked(let retryInMs):
            call.reject(
                "Too many attempts",
                "ATTEMPTS_LOCKED",
                nil,
                ["retryInMs": retryInMs]
            )
        case VaultError.biometryCancelled(let message):
            call.reject(message, "BIOMETRY_CANCELLED")
        case VaultError.biometryInvalidated:
            call.reject("Biometry changed, the PIN is needed", "BIOMETRY_INVALIDATED")
        case VaultError.sealedEntriesWithoutKey:
            call.reject("Sealed entries are waiting for their key", "VAULT_MISSING")
        case VaultError.keychain(let status):
            call.reject("Keychain error: \(status)", "KEYCHAIN_ERROR")
        default:
            call.reject("\(error)", "VAULT_ERROR")
        }
    }
}
