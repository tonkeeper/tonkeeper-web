/**
 * Solana wallet entry held inside an `AccountMultichain`.
 *
 * `rawAddress` is the base58-encoded ed25519 public key (32 bytes →
 * 43–44 base58 chars; Solana addresses *are* the public key).
 *
 * `publicKey` is hex-encoded ed25519 public key. Redundant with
 * `rawAddress` in encoding-but-not-bytes, kept for cross-chain symmetry.
 *
 * Derivation: chain-kit's default Solana path, BIP-44 over ed25519 via
 * SLIP-0010 at `DEFAULT_BIP44_PATH.sol` (`m/44'/501'/0'/0'`). Accounts that
 * predate Solana support gain this wallet through `addMissingMultichainChains`.
 */
export type SolWallet = {
    id: string;
    chain: 'sol';
    rawAddress: string;
    publicKey: string;
    derivationPath: string;
};
