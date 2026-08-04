import type { Idl } from "@coral-xyz/anchor";
import type { Vault } from "./generated/vault.js";
import { VAULT_IDL } from "./generated/idl.js";
import type { PublicKeyInput } from "./pdas.js";
import { publicKey } from "./pdas.js";
import { VAULT_PROGRAM_ID } from "./constants.js";

export type { Vault } from "./generated/vault.js";

/** Returns a fresh IDL object with the requested deployment address. */
export function loadVaultIdl(programId: PublicKeyInput = VAULT_PROGRAM_ID): Vault {
  return {
    ...structuredClone(VAULT_IDL),
    address: publicKey(programId).toBase58(),
  } as Vault;
}

export function loadVaultAnchorIdl(programId: PublicKeyInput = VAULT_PROGRAM_ID): Idl {
  return loadVaultIdl(programId) as Idl;
}
