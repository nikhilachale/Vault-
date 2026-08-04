import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import { VAULT_PROGRAM_ID } from "./constants.js";

export type PublicKeyInput = PublicKey | string;
export type IntegerInput = BN | bigint | number | string;

const U64_MAX = (1n << 64n) - 1n;

export function publicKey(value: PublicKeyInput): PublicKey {
  return value instanceof PublicKey ? value : new PublicKey(value);
}

export function integer(value: IntegerInput, field: string): bigint {
  const parsed = BN.isBN(value)
    ? BigInt(value.toString(10))
    : typeof value === "bigint"
      ? value
      : typeof value === "number"
        ? BigInt(assertSafeInteger(value, field))
        : BigInt(value);
  return parsed;
}

function assertSafeInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${field} must be a safe integer`);
  }
  return value;
}

export function u64(value: IntegerInput, field: string): bigint {
  const parsed = integer(value, field);
  if (parsed < 0n || parsed > U64_MAX) {
    throw new RangeError(`${field} must fit in an unsigned 64-bit integer`);
  }
  return parsed;
}

export function i64(value: IntegerInput, field: string): bigint {
  const parsed = integer(value, field);
  const min = -(1n << 63n);
  const max = (1n << 63n) - 1n;
  if (parsed < min || parsed > max) {
    throw new RangeError(`${field} must fit in a signed 64-bit integer`);
  }
  return parsed;
}

export function toAnchorBn(value: IntegerInput, field: string, signed = false): BN {
  return new BN((signed ? i64(value, field) : u64(value, field)).toString(10), 10);
}

export function u64Seed(value: IntegerInput): Buffer {
  const seed = Buffer.alloc(8);
  seed.writeBigUInt64LE(u64(value, "vaultNonce"));
  return seed;
}

export function deriveVaultPda(
  owner: PublicKeyInput,
  vaultNonce: IntegerInput,
  programId: PublicKeyInput = VAULT_PROGRAM_ID,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), publicKey(owner).toBuffer(), u64Seed(vaultNonce)],
    publicKey(programId),
  );
}

export function deriveCustodyAuthorityPda(
  vault: PublicKeyInput,
  programId: PublicKeyInput = VAULT_PROGRAM_ID,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("authority"), publicKey(vault).toBuffer()],
    publicKey(programId),
  );
}

export function deriveTokenCustodyPda(
  vault: PublicKeyInput,
  programId: PublicKeyInput = VAULT_PROGRAM_ID,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("custody"), publicKey(vault).toBuffer()],
    publicKey(programId),
  );
}
