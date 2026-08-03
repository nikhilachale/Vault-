export type Address = string;
export type VaultStatus = "active" | "claimable" | "claimed" | "cancelled";
export type TimerPreset = "demo-2m" | "demo-10m" | "30d" | "90d" | "180d" | "365d";

export interface VaultAccount {
  address: Address;
  owner: Address;
  beneficiary: Address;
  mint: Address;
  amount: bigint;
  lastCheckInAt: number;
  inactivityPeriodSeconds: number;
  status: VaultStatus;
}

export interface UnsignedInstruction<T extends string, D> {
  kind: T;
  accounts: Record<string, Address>;
  data: D;
}

export const TIMER_SECONDS: Record<TimerPreset, number> = {
  "demo-2m": 120, "demo-10m": 600, "30d": 2_592_000, "90d": 7_776_000,
  "180d": 15_552_000, "365d": 31_536_000,
};

function address(value: Address, field: string): Address {
  if (!value.trim()) throw new Error(`${field} is required`);
  return value;
}
function positive(value: bigint, field: string): bigint {
  if (value <= BigInt(0)) throw new Error(`${field} must be positive`);
  return value;
}

export function buildCreateVault(args: { owner: Address; beneficiary: Address; mint: Address; amount: bigint; inactivityPeriodSeconds: number }) {
  if (!Number.isInteger(args.inactivityPeriodSeconds) || args.inactivityPeriodSeconds <= 0) throw new Error("inactivityPeriodSeconds must be a positive integer");
  return <UnsignedInstruction<"createVault", { amount: bigint; inactivityPeriodSeconds: number }>>{
    kind: "createVault",
    accounts: { owner: address(args.owner, "owner"), beneficiary: address(args.beneficiary, "beneficiary"), mint: address(args.mint, "mint") },
    data: { amount: positive(args.amount, "amount"), inactivityPeriodSeconds: args.inactivityPeriodSeconds },
  };
}

export function buildCheckIn(args: { owner: Address; vault: Address }) {
  return <UnsignedInstruction<"checkIn", Record<string, never>>>{ kind: "checkIn", accounts: { owner: address(args.owner, "owner"), vault: address(args.vault, "vault") }, data: {} };
}

export function buildClaim(args: { beneficiary: Address; vault: Address; destination: Address }) {
  return <UnsignedInstruction<"claim", Record<string, never>>>{ kind: "claim", accounts: { beneficiary: address(args.beneficiary, "beneficiary"), vault: address(args.vault, "vault"), destination: address(args.destination, "destination") }, data: {} };
}

export function claimableAt(vault: Pick<VaultAccount, "lastCheckInAt" | "inactivityPeriodSeconds">): number {
  return vault.lastCheckInAt + vault.inactivityPeriodSeconds;
}

export interface WalletAdapter {
  publicKey: Address | null;
  connect(): Promise<Address>;
  disconnect(): Promise<void>;
  signAndSend(instruction: UnsignedInstruction<string, unknown>): Promise<{ signature: string }>;
}
