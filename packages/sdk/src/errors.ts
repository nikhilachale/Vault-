import { AnchorError } from "@coral-xyz/anchor";

export interface VaultErrorDescriptor {
  code: number;
  name: string;
  message: string;
}

export const VAULT_ERRORS: readonly VaultErrorDescriptor[] = [
  { code: 6000, name: "ZeroAmount", message: "Amount must be positive." },
  { code: 6001, name: "InvalidBeneficiary", message: "Beneficiary must be non-default and different from the owner." },
  { code: 6002, name: "InvalidInactivityPeriod", message: "Inactivity period is outside the supported bounds." },
  { code: 6003, name: "InvalidGracePeriod", message: "Grace period is outside the supported bounds." },
  { code: 6004, name: "ArithmeticOverflow", message: "The vault timestamp or balance arithmetic overflowed." },
  { code: 6005, name: "UnsupportedVersion", message: "This vault version is not supported by the client." },
  { code: 6006, name: "InvalidStatus", message: "The vault is not in the required lifecycle state." },
  { code: 6007, name: "InactivityPeriodNotElapsed", message: "The inactivity period has not elapsed yet." },
  { code: 6008, name: "ActivationNotStarted", message: "Activation has not been started." },
  { code: 6009, name: "GracePeriodNotElapsed", message: "The grace period has not elapsed yet." },
  { code: 6010, name: "EmptyVault", message: "The vault has no spendable assets." },
  { code: 6011, name: "WrongAsset", message: "The supplied asset type, mint, or custody account does not match the vault." },
  { code: 6012, name: "AlreadyClaimed", message: "The vault has already been claimed." },
  { code: 6013, name: "CustodyNotEmpty", message: "Token custody is not empty." },
  { code: 6014, name: "UnsupportedTokenExtension", message: "Token-2022 mint extensions are not supported in V0." },
  { code: 6015, name: "InvalidTokenMint", message: "The token mint data is invalid." },
  { code: 6016, name: "InvalidRentBalance", message: "The custody balance is below its rent reserve." },
] as const;

const BY_CODE = new Map(VAULT_ERRORS.map((entry) => [entry.code, entry]));
const BY_NAME = new Map(VAULT_ERRORS.map((entry) => [entry.name, entry]));

export class VaultSdkError extends Error {
  readonly code: number | null;
  readonly programError: string | null;
  readonly cause: unknown;

  constructor(message: string, options: { code?: number; programError?: string; cause?: unknown } = {}) {
    super(message);
    this.name = "VaultSdkError";
    this.code = options.code ?? null;
    this.programError = options.programError ?? null;
    this.cause = options.cause;
  }
}

export function mapVaultError(error: unknown): VaultSdkError {
  if (error instanceof VaultSdkError) return error;
  const descriptor = identifyVaultError(error);
  if (descriptor) {
    return new VaultSdkError(descriptor.message, {
      code: descriptor.code,
      programError: descriptor.name,
      cause: error,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new VaultSdkError(message || "Vault transaction failed.", { cause: error });
}

export function readableVaultError(error: unknown): string {
  return mapVaultError(error).message;
}

function identifyVaultError(error: unknown): VaultErrorDescriptor | undefined {
  if (error instanceof AnchorError) {
    return BY_CODE.get(error.error.errorCode.number) ?? BY_NAME.get(error.error.errorCode.code);
  }

  if (isRecord(error)) {
    const nested = isRecord(error.error) ? error.error : undefined;
    const errorCode = nested && isRecord(nested.errorCode) ? nested.errorCode : undefined;
    const numericCode = errorCode?.number;
    if (typeof numericCode === "number" && BY_CODE.has(numericCode)) return BY_CODE.get(numericCode);
    const namedCode = errorCode?.code;
    if (typeof namedCode === "string" && BY_NAME.has(namedCode)) return BY_NAME.get(namedCode);

    const logs = Array.isArray(error.logs) && error.logs.every((log) => typeof log === "string")
      ? error.logs as string[]
      : undefined;
    if (logs) {
      try {
        const parsed = AnchorError.parse(logs);
        if (parsed) return BY_CODE.get(parsed.error.errorCode.number) ?? BY_NAME.get(parsed.error.errorCode.code);
      } catch {
        // Fall through to the transport message parser.
      }
    }
  }

  const message = error instanceof Error ? error.message : String(error);
  const custom = /custom program error:\s*(0x[\da-f]+|\d+)/i.exec(message)?.[1];
  if (custom) return BY_CODE.get(Number(custom));
  for (const descriptor of VAULT_ERRORS) {
    if (message.includes(descriptor.name)) return descriptor;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
