export type PersistedVaultStatus = "active" | "grace" | "claimed" | "cancelled";
export type DisplayVaultStatus = PersistedVaultStatus | "activation-eligible" | "claimable";

export interface ChainVault {
  address: string;
  owner: string;
  beneficiary: string;
  asset: { kind: "sol"; decimals: 9; symbol: "SOL" } | { kind: "token"; decimals: number; symbol?: string; mint: string };
  amount: bigint;
  status: PersistedVaultStatus;
  effectiveStatus: DisplayVaultStatus;
  createdAt: number;
  lastCheckInAt: number;
  inactivityPeriodSeconds: number;
  gracePeriodSeconds: number;
  activationEligibleAt: number;
  claimableAt: number | null;
  activationStartedAt: number | null;
  claimedAt: number | null;
  lastSignature?: string;
}

export interface VaultDiscovery {
  vaults: ChainVault[];
  chainUnixTime: number;
}

export function displayStatus(vault: ChainVault): DisplayVaultStatus {
  return vault.effectiveStatus;
}

export function nextBoundary(vault: ChainVault): number | null {
  const status = displayStatus(vault);
  if (status === "active") return vault.activationEligibleAt;
  if (status === "grace") return vault.claimableAt;
  return null;
}

export function canAct(action: "checkIn" | "startActivation" | "recover" | "claim" | "update" | "cancel", vault: ChainVault, wallet: string): boolean {
  const status = displayStatus(vault);
  if (action === "startActivation") return status === "activation-eligible";
  if (action === "claim") return status === "claimable" && wallet === vault.beneficiary;
  if (action === "recover") return status === "grace" && wallet === vault.owner;
  if (action === "checkIn") return (status === "active" || status === "activation-eligible") && wallet === vault.owner;
  if (action === "update") return status === "active" && wallet === vault.owner;
  return status !== "claimed" && status !== "cancelled" && wallet === vault.owner;
}

export function formatAssetAmount(vault: ChainVault): string {
  const scale = BigInt(10) ** BigInt(vault.asset.decimals);
  const whole = vault.amount / scale;
  const fraction = (vault.amount % scale).toString().padStart(vault.asset.decimals, "0").replace(/0+$/, "").slice(0, 6);
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function parseSolAmount(value: string): bigint {
  if (!/^\d+(\.\d{1,9})?$/.test(value)) throw new Error("Enter a positive SOL amount with at most 9 decimals.");
  const [whole, fraction = ""] = value.split(".");
  const lamports = BigInt(whole) * BigInt(1_000_000_000) + BigInt(fraction.padEnd(9, "0"));
  if (lamports <= BigInt(0)) throw new Error("Deposit must be greater than zero.");
  return lamports;
}

export function shortAddress(value: string): string {
  return value.length > 12 ? `${value.slice(0, 5)}…${value.slice(-5)}` : value;
}
