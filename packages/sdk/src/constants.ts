import { PublicKey } from "@solana/web3.js";

export const VAULT_PROGRAM_ADDRESS = "FZZw4RRPKjLyizaPsC3drWqEwuhqacktgGRofnqru495";
export const VAULT_PROGRAM_ID = new PublicKey(VAULT_PROGRAM_ADDRESS);

export const VAULT_VERSION = 0;
export const MIN_INACTIVITY_PERIOD = 120n;
export const MAX_INACTIVITY_PERIOD = 10n * 365n * 24n * 60n * 60n;
export const MIN_GRACE_PERIOD = 60n;
export const MAX_GRACE_PERIOD = 365n * 24n * 60n * 60n;

export const VAULT_ACCOUNT_SIZE = 197;
export const SOL_CUSTODY_ACCOUNT_SIZE = 41;

export const VAULT_ACCOUNT_OFFSETS = {
  version: 8,
  bump: 9,
  status: 10,
  owner: 11,
  beneficiary: 43,
  assetMint: 75,
  custodyAccount: 107,
} as const;

export const TIMER_SECONDS = {
  "demo-2m": 120,
  "demo-10m": 600,
  "30d": 2_592_000,
  "90d": 7_776_000,
  "180d": 15_552_000,
  "365d": 31_536_000,
} as const;

export type TimerPreset = keyof typeof TIMER_SECONDS;
