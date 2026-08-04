import * as sdkModule from "@vault/sdk";
import type { ChainConfig } from "./config";
import type { VaultDiscovery } from "./vault-model";

export type TimerPreset = import("@vault/sdk").TimerPreset;
export const TIMER_SECONDS = sdkModule.TIMER_SECONDS;

export interface WalletSigner {
  publicKey: { toBase58(): string };
  signTransaction?(transaction: unknown): Promise<unknown>;
  signAllTransactions?(transactions: unknown[]): Promise<unknown[]>;
  signAndSendTransaction?(transaction: unknown): Promise<{ signature: string }>;
}

export interface ConfirmedTransaction {
  signature: string;
  slot: number;
}

interface TransactionOptions {
  onSubmitted(signature: string): void;
}

export interface VaultSdkClient {
  discoverVaults(args: { wallet: string; includeHistory: true }): Promise<VaultDiscovery>;
  createAndDepositSol(args: { beneficiary: string; amountLamports: bigint; inactivityPeriodSeconds: number; gracePeriodSeconds: number }, options: TransactionOptions): Promise<ConfirmedTransaction>;
  checkIn(vault: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
  startActivation(vault: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
  cancelActivation(vault: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
  updateBeneficiary(vault: string, beneficiary: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
  updateSchedule(vault: string, schedule: { inactivityPeriodSeconds: number; gracePeriodSeconds: number }, options: TransactionOptions): Promise<ConfirmedTransaction>;
  cancelAndRefund(vault: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
  claim(vault: string, options: TransactionOptions): Promise<ConfirmedTransaction>;
}

type ClientFactory = (args: { rpcUrl: string; programId: string; commitment: "confirmed"; wallet: WalletSigner }) => VaultSdkClient;

function clientFactory(): ClientFactory | null {
  // Keep this lookup opaque to the bundler while Phase 3 is concurrent. A direct
  // property access causes webpack to warn that today's baseline lacks the export.
  const exportName = ["create", "Vault", "Web", "Client"].join("");
  const candidate = (sdkModule as unknown as Record<string, unknown>)[exportName];
  return typeof candidate === "function" ? candidate as ClientFactory : null;
}

export class SdkUnavailableError extends Error {
  constructor() {
    super("The installed @vault/sdk does not include the connected web client yet. Add the documented createVaultWebClient adapter, then rebuild the web app.");
    this.name = "SdkUnavailableError";
  }
}

export function hasOnChainSdk(): boolean {
  return clientFactory() !== null;
}

export function createChainClient(config: ChainConfig, wallet: WalletSigner): VaultSdkClient {
  const factory = clientFactory();
  if (!factory) throw new SdkUnavailableError();
  return factory({ rpcUrl: config.rpcUrl, programId: config.programId, commitment: "confirmed", wallet });
}
