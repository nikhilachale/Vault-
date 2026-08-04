import type BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import type { IntegerInput } from "./pdas.js";
import { integer } from "./pdas.js";

export type PersistedVaultStatus = "active" | "grace" | "claimed" | "cancelled";
export type EffectiveVaultStatus = PersistedVaultStatus | "claimable";

export interface VaultAccount {
  address: PublicKey;
  version: number;
  bump: number;
  status: PersistedVaultStatus;
  owner: PublicKey;
  beneficiary: PublicKey;
  assetMint: PublicKey;
  custodyAccount: PublicKey;
  createdAt: bigint;
  lastCheckIn: bigint;
  inactivityPeriod: bigint;
  gracePeriod: bigint;
  activationStartedAt: bigint | null;
  claimedAt: bigint | null;
  vaultNonce: bigint;
}

export interface VaultWithBalance extends VaultAccount {
  amount: bigint;
  asset: "sol" | "token";
}

export function activationEligibleAt(
  vault: Pick<VaultAccount, "lastCheckIn" | "inactivityPeriod">,
): bigint {
  return checkedTimestampAdd(vault.lastCheckIn, vault.inactivityPeriod);
}

export function claimableAt(
  vault: Pick<VaultAccount, "activationStartedAt" | "gracePeriod">,
): bigint | null {
  if (vault.activationStartedAt === null) return null;
  return checkedTimestampAdd(vault.activationStartedAt, vault.gracePeriod);
}

export function effectiveStatus(
  vault: Pick<VaultAccount, "status" | "activationStartedAt" | "gracePeriod">,
  now: IntegerInput = BigInt(Math.floor(Date.now() / 1_000)),
): EffectiveVaultStatus {
  if (vault.status !== "grace") return vault.status;
  const boundary = claimableAt(vault);
  return boundary !== null && integer(now, "now") >= boundary ? "claimable" : "grace";
}

function checkedTimestampAdd(left: bigint, right: bigint): bigint {
  const result = left + right;
  const min = -(1n << 63n);
  const max = (1n << 63n) - 1n;
  if (result < min || result > max) {
    throw new RangeError("timestamp arithmetic exceeds a signed 64-bit integer");
  }
  return result;
}

export function bnToBigInt(value: BN): bigint {
  return BigInt(value.toString(10));
}
