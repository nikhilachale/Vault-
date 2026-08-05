import {
  BorshAccountsCoder,
  BorshInstructionCoder,
  Program,
  type Provider,
} from "@coral-xyz/anchor";
import BN from "bn.js";
import { getAccount } from "@solana/spl-token";
import {
  type AccountInfo,
  type Commitment,
  type Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  MAX_GRACE_PERIOD,
  MAX_INACTIVITY_PERIOD,
  MIN_GRACE_PERIOD,
  MIN_INACTIVITY_PERIOD,
  SOL_CUSTODY_ACCOUNT_SIZE,
  VAULT_ACCOUNT_OFFSETS,
  VAULT_PROGRAM_ID,
  VAULT_VERSION,
} from "./constants.js";
import type { Vault } from "./generated/vault.js";
import { loadVaultAnchorIdl, loadVaultIdl } from "./idl.js";
import {
  deriveCustodyAuthorityPda,
  deriveTokenCustodyPda,
  deriveVaultPda,
  i64,
  publicKey,
  toAnchorBn,
  u64,
  type IntegerInput,
  type PublicKeyInput,
} from "./pdas.js";
import {
  bnToBigInt,
  type PersistedVaultStatus,
  type VaultAccount,
  type VaultWithBalance,
} from "./state.js";
import { resolveMint, resolveTokenAccount } from "./token.js";

type AccountMap = Record<string, PublicKeyInput>;

interface RuntimeIdlAccount {
  name: string;
  writable?: boolean;
  signer?: boolean;
  address?: string;
  accounts?: RuntimeIdlAccount[];
}

interface RuntimeIdlInstruction {
  name: string;
  accounts: RuntimeIdlAccount[];
}

interface DecodedVault {
  version: number;
  bump: number;
  status: Record<string, Record<string, never>>;
  owner: PublicKey;
  beneficiary: PublicKey;
  assetMint: PublicKey;
  custodyAccount: PublicKey;
  createdAt: BN;
  lastCheckIn: BN;
  inactivityPeriod: BN;
  gracePeriod: BN;
  activationStartedAt: BN | null;
  claimedAt: BN | null;
  vaultNonce: BN;
}

export interface VaultClientOptions {
  programId?: PublicKeyInput;
  commitment?: Commitment;
}

export interface SolCreateAndDepositArgs {
  asset: "sol";
  owner: PublicKeyInput;
  beneficiary: PublicKeyInput;
  vaultNonce: IntegerInput;
  amount: IntegerInput;
  inactivityPeriod: IntegerInput;
  gracePeriod: IntegerInput;
}

export interface TokenCreateAndDepositArgs {
  asset: "token";
  owner: PublicKeyInput;
  beneficiary: PublicKeyInput;
  mint: PublicKeyInput;
  vaultNonce: IntegerInput;
  amount: IntegerInput;
  inactivityPeriod: IntegerInput;
  gracePeriod: IntegerInput;
  source?: PublicKeyInput;
}

export type CreateAndDepositArgs = SolCreateAndDepositArgs | TokenCreateAndDepositArgs;

export interface VaultInstructionBundle {
  vault: PublicKey;
  custodyAuthority: PublicKey;
  custody: PublicKey;
  instructions: TransactionInstruction[];
  transaction: Transaction;
  tokenProgram: PublicKey | null;
}

export interface AdditionalDepositArgs {
  owner: PublicKeyInput;
  vault: PublicKeyInput;
  amount: IntegerInput;
  source?: PublicKeyInput;
}

export interface ClaimArgs {
  beneficiary: PublicKeyInput;
  vault: PublicKeyInput;
  destination?: PublicKeyInput;
}

export interface CloseArgs {
  owner: PublicKeyInput;
  vault: PublicKeyInput;
  refund?: PublicKeyInput;
}

export interface PostClaimCloseArgs {
  owner: PublicKeyInput;
  vault: PublicKeyInput;
  destination?: PublicKeyInput;
}

export class VaultClient {
  readonly connection: Connection;
  readonly programId: PublicKey;
  readonly commitment: Commitment;
  readonly idl: Vault;

  readonly #accountCoder: BorshAccountsCoder;
  readonly #instructionCoder: BorshInstructionCoder;

  constructor(connection: Connection, options: VaultClientOptions = {}) {
    this.connection = connection;
    this.programId = publicKey(options.programId ?? VAULT_PROGRAM_ID);
    this.commitment = options.commitment ?? "confirmed";
    this.idl = loadVaultIdl(this.programId);
    const anchorIdl = loadVaultAnchorIdl(this.programId);
    this.#accountCoder = new BorshAccountsCoder(anchorIdl);
    this.#instructionCoder = new BorshInstructionCoder(anchorIdl);
  }

  anchorProgram(provider: Provider): Program<Vault> {
    return new Program(this.idl, provider);
  }

  decodeVault(addressInput: PublicKeyInput, data: Buffer | Uint8Array): VaultAccount {
    const address = publicKey(addressInput);
    const decoded = this.#accountCoder.decode("vault", Buffer.from(data)) as DecodedVault;
    const status = decodeStatus(decoded.status);
    const vault: VaultAccount = {
      address,
      version: decoded.version,
      bump: decoded.bump,
      status,
      owner: decoded.owner,
      beneficiary: decoded.beneficiary,
      assetMint: decoded.assetMint,
      custodyAccount: decoded.custodyAccount,
      createdAt: bnToBigInt(decoded.createdAt),
      lastCheckIn: bnToBigInt(decoded.lastCheckIn),
      inactivityPeriod: bnToBigInt(decoded.inactivityPeriod),
      gracePeriod: bnToBigInt(decoded.gracePeriod),
      activationStartedAt: decoded.activationStartedAt ? bnToBigInt(decoded.activationStartedAt) : null,
      claimedAt: decoded.claimedAt ? bnToBigInt(decoded.claimedAt) : null,
      vaultNonce: bnToBigInt(decoded.vaultNonce),
    };
    this.#assertVaultIntegrity(vault);
    return vault;
  }

  async fetchVault(addressInput: PublicKeyInput): Promise<VaultAccount> {
    const address = publicKey(addressInput);
    const info = await this.connection.getAccountInfo(address, this.commitment);
    if (!info) throw new Error(`Vault account ${address.toBase58()} does not exist`);
    this.#assertProgramOwner(address, info);
    return this.decodeVault(address, info.data);
  }

  async fetchVaultWithBalance(addressInput: PublicKeyInput): Promise<VaultWithBalance> {
    const vault = await this.fetchVault(addressInput);
    if (vault.assetMint.equals(PublicKey.default)) {
      const [lamports, rent] = await Promise.all([
        this.connection.getBalance(vault.custodyAccount, this.commitment),
        this.connection.getMinimumBalanceForRentExemption(SOL_CUSTODY_ACCOUNT_SIZE, this.commitment),
      ]);
      return { ...vault, asset: "sol", amount: BigInt(Math.max(0, lamports - rent)) };
    }
    const mint = await resolveMint(this.connection, vault.assetMint, this.commitment);
    const custody = await getAccount(
      this.connection,
      vault.custodyAccount,
      this.commitment,
      mint.tokenProgram,
    );
    return { ...vault, asset: "token", amount: custody.amount };
  }

  async findByOwner(owner: PublicKeyInput): Promise<VaultAccount[]> {
    return this.#findByIdentity(VAULT_ACCOUNT_OFFSETS.owner, owner);
  }

  async findByBeneficiary(beneficiary: PublicKeyInput): Promise<VaultAccount[]> {
    return this.#findByIdentity(VAULT_ACCOUNT_OFFSETS.beneficiary, beneficiary);
  }

  async buildCreateAndDeposit(args: CreateAndDepositArgs): Promise<VaultInstructionBundle> {
    const owner = publicKey(args.owner);
    const beneficiary = publicKey(args.beneficiary);
    if (owner.equals(beneficiary)) throw new Error("Beneficiary cannot be the owner");
    const vaultNonce = u64(args.vaultNonce, "vaultNonce");
    const amount = positiveAmount(args.amount);
    const { inactivityPeriod, gracePeriod } = validateSchedule(args.inactivityPeriod, args.gracePeriod);
    const [vault] = deriveVaultPda(owner, vaultNonce, this.programId);
    const [custodyAuthority] = deriveCustodyAuthorityPda(vault, this.programId);

    if (args.asset === "sol") {
      const create = this.#instruction("createVault", {
        vaultNonce: toAnchorBn(vaultNonce, "vaultNonce"),
        inactivityPeriod: toAnchorBn(inactivityPeriod, "inactivityPeriod", true),
        gracePeriod: toAnchorBn(gracePeriod, "gracePeriod", true),
      }, { owner, beneficiary, vault, custodyAuthority, systemProgram: SystemProgram.programId });
      const deposit = this.#instruction("deposit", {
        amount: toAnchorBn(amount, "amount"),
      }, { owner, vault, custodyAuthority, systemProgram: SystemProgram.programId });
      const instructions = [create, deposit];
      return {
        vault,
        custodyAuthority,
        custody: custodyAuthority,
        instructions,
        transaction: transaction(owner, instructions),
        tokenProgram: null,
      };
    }

    const mint = await resolveMint(this.connection, args.mint, this.commitment);
    const source = await resolveTokenAccount({
      connection: this.connection,
      mint: mint.mint,
      authority: owner,
      tokenProgram: mint.tokenProgram,
      tokenAccount: args.source,
      commitment: this.commitment,
    });
    const [custody] = deriveTokenCustodyPda(vault, this.programId);
    const create = this.#instruction("createTokenVault", {
      vaultNonce: toAnchorBn(vaultNonce, "vaultNonce"),
      inactivityPeriod: toAnchorBn(inactivityPeriod, "inactivityPeriod", true),
      gracePeriod: toAnchorBn(gracePeriod, "gracePeriod", true),
    }, {
      owner,
      beneficiary,
      mint: mint.mint,
      vault,
      custodyAuthority,
      custody,
      tokenProgram: mint.tokenProgram,
      systemProgram: SystemProgram.programId,
    });
    const deposit = this.#instruction("depositToken", {
      amount: toAnchorBn(amount, "amount"),
    }, {
      owner,
      vault,
      source,
      custodyAuthority,
      custody,
      mint: mint.mint,
      tokenProgram: mint.tokenProgram,
    });
    const instructions = [create, deposit];
    return {
      vault,
      custodyAuthority,
      custody,
      instructions,
      transaction: transaction(owner, instructions),
      tokenProgram: mint.tokenProgram,
    };
  }

  async buildAdditionalDeposit(args: AdditionalDepositArgs): Promise<TransactionInstruction> {
    const owner = publicKey(args.owner);
    const vault = await this.fetchVault(args.vault);
    assertIdentity("owner", owner, vault.owner);
    const amount = positiveAmount(args.amount);
    const [custodyAuthority] = deriveCustodyAuthorityPda(vault.address, this.programId);
    if (vault.assetMint.equals(PublicKey.default)) {
      return this.#instruction("deposit", { amount: toAnchorBn(amount, "amount") }, {
        owner,
        vault: vault.address,
        custodyAuthority,
        systemProgram: SystemProgram.programId,
      });
    }
    const mint = await resolveMint(this.connection, vault.assetMint, this.commitment);
    const source = await resolveTokenAccount({
      connection: this.connection,
      mint: mint.mint,
      authority: owner,
      tokenProgram: mint.tokenProgram,
      tokenAccount: args.source,
      commitment: this.commitment,
    });
    return this.#instruction("depositToken", { amount: toAnchorBn(amount, "amount") }, {
      owner,
      vault: vault.address,
      source,
      custodyAuthority,
      custody: vault.custodyAccount,
      mint: mint.mint,
      tokenProgram: mint.tokenProgram,
    });
  }

  buildCheckIn(args: { owner: PublicKeyInput; vault: PublicKeyInput }): TransactionInstruction {
    return this.#instruction("checkIn", {}, args);
  }

  buildStartActivation(args: { starter: PublicKeyInput; vault: PublicKeyInput }): TransactionInstruction {
    return this.#instruction("startActivation", {}, args);
  }

  buildCancelActivation(args: { owner: PublicKeyInput; vault: PublicKeyInput }): TransactionInstruction {
    return this.#instruction("cancelActivation", {}, args);
  }

  buildUpdateBeneficiary(args: {
    owner: PublicKeyInput;
    newBeneficiary: PublicKeyInput;
    vault: PublicKeyInput;
  }): TransactionInstruction {
    const owner = publicKey(args.owner);
    const newBeneficiary = publicKey(args.newBeneficiary);
    if (owner.equals(newBeneficiary)) throw new Error("Beneficiary cannot be the owner");
    return this.#instruction("updateBeneficiary", {}, { ...args, owner, newBeneficiary });
  }

  buildUpdateSchedule(args: {
    owner: PublicKeyInput;
    vault: PublicKeyInput;
    inactivityPeriod: IntegerInput;
    gracePeriod: IntegerInput;
  }): TransactionInstruction {
    const schedule = validateSchedule(args.inactivityPeriod, args.gracePeriod);
    return this.#instruction("updateSchedule", {
      inactivityPeriod: toAnchorBn(schedule.inactivityPeriod, "inactivityPeriod", true),
      gracePeriod: toAnchorBn(schedule.gracePeriod, "gracePeriod", true),
    }, { owner: args.owner, vault: args.vault });
  }

  async buildClaim(args: ClaimArgs): Promise<TransactionInstruction> {
    const beneficiary = publicKey(args.beneficiary);
    const vault = await this.fetchVault(args.vault);
    assertIdentity("beneficiary", beneficiary, vault.beneficiary);
    const [custodyAuthority] = deriveCustodyAuthorityPda(vault.address, this.programId);
    if (vault.assetMint.equals(PublicKey.default)) {
      return this.#instruction("claim", {}, {
        beneficiary,
        vault: vault.address,
        custodyAuthority,
      });
    }
    const mint = await resolveMint(this.connection, vault.assetMint, this.commitment);
    const destination = await resolveTokenAccount({
      connection: this.connection,
      mint: mint.mint,
      authority: beneficiary,
      tokenProgram: mint.tokenProgram,
      tokenAccount: args.destination,
      commitment: this.commitment,
    });
    return this.#instruction("claimToken", {}, {
      beneficiary,
      vault: vault.address,
      custodyAuthority,
      custody: vault.custodyAccount,
      destination,
      mint: mint.mint,
      tokenProgram: mint.tokenProgram,
    });
  }

  async buildCancelAndClose(args: CloseArgs): Promise<TransactionInstruction> {
    const owner = publicKey(args.owner);
    const vault = await this.fetchVault(args.vault);
    assertIdentity("owner", owner, vault.owner);
    const [custodyAuthority] = deriveCustodyAuthorityPda(vault.address, this.programId);
    if (vault.assetMint.equals(PublicKey.default)) {
      return this.#instruction("closeVault", {}, {
        owner,
        vault: vault.address,
        custodyAuthority,
      });
    }
    const mint = await resolveMint(this.connection, vault.assetMint, this.commitment);
    const refund = await resolveTokenAccount({
      connection: this.connection,
      mint: mint.mint,
      authority: owner,
      tokenProgram: mint.tokenProgram,
      tokenAccount: args.refund,
      commitment: this.commitment,
    });
    return this.#instruction("closeTokenVault", {}, {
      owner,
      vault: vault.address,
      custodyAuthority,
      custody: vault.custodyAccount,
      refund,
      mint: mint.mint,
      tokenProgram: mint.tokenProgram,
    });
  }

  async buildPostClaimClose(args: PostClaimCloseArgs): Promise<TransactionInstruction> {
    const owner = publicKey(args.owner);
    const vault = await this.fetchVault(args.vault);
    assertIdentity("owner", owner, vault.owner);
    const [custodyAuthority] = deriveCustodyAuthorityPda(vault.address, this.programId);
    if (vault.assetMint.equals(PublicKey.default)) {
      return this.#instruction("closeClaimedVault", {}, {
        owner,
        vault: vault.address,
        beneficiary: vault.beneficiary,
        custodyAuthority,
      });
    }
    const mint = await resolveMint(this.connection, vault.assetMint, this.commitment);
    const destination = await resolveTokenAccount({
      connection: this.connection,
      mint: mint.mint,
      authority: vault.beneficiary,
      tokenProgram: mint.tokenProgram,
      tokenAccount: args.destination,
      commitment: this.commitment,
    });
    return this.#instruction("closeClaimedTokenVault", {}, {
      owner,
      vault: vault.address,
      custodyAuthority,
      beneficiary: vault.beneficiary,
      custody: vault.custodyAccount,
      destination,
      mint: mint.mint,
      tokenProgram: mint.tokenProgram,
    });
  }

  #instruction(name: string, args: Record<string, unknown>, accounts: AccountMap): TransactionInstruction {
    const instruction = (this.idl.instructions as RuntimeIdlInstruction[]).find((item) => item.name === name);
    if (!instruction) throw new Error(`Instruction ${name} is missing from the Vault IDL`);
    const metas = flattenAccounts(instruction.accounts).map((account) => {
      const value = accounts[account.name] ?? account.address;
      if (!value) throw new Error(`Account ${account.name} is required for ${name}`);
      return {
        pubkey: publicKey(value),
        isSigner: account.signer ?? false,
        isWritable: account.writable ?? false,
      };
    });
    const data = this.#instructionCoder.encode(name, args);
    if (!data) throw new Error(`Unable to encode ${name} from the Vault IDL`);
    return new TransactionInstruction({ programId: this.programId, keys: metas, data });
  }

  async #findByIdentity(offset: number, identity: PublicKeyInput): Promise<VaultAccount[]> {
    const discriminator = this.idl.accounts.find((account) => account.name === "vault")?.discriminator;
    if (!discriminator) throw new Error("Vault account discriminator is missing from the IDL");
    const accounts = await this.connection.getProgramAccounts(this.programId, {
      commitment: this.commitment,
      filters: [
        { memcmp: { offset: 0, bytes: Buffer.from(discriminator).toString("base64"), encoding: "base64" } },
        { memcmp: { offset, bytes: publicKey(identity).toBase58() } },
      ],
    });
    return accounts.map(({ pubkey, account }) => this.decodeVault(pubkey, account.data));
  }

  #assertProgramOwner(address: PublicKey, info: AccountInfo<Buffer>): void {
    if (!info.owner.equals(this.programId)) {
      throw new Error(`Account ${address.toBase58()} is not owned by ${this.programId.toBase58()}`);
    }
  }

  #assertVaultIntegrity(vault: VaultAccount): void {
    if (vault.version !== VAULT_VERSION) {
      throw new Error(`Unsupported vault version ${vault.version}`);
    }
    const [expected, bump] = deriveVaultPda(vault.owner, vault.vaultNonce, this.programId);
    if (!expected.equals(vault.address) || bump !== vault.bump) {
      throw new Error(`Vault ${vault.address.toBase58()} does not match its canonical PDA`);
    }
    const expectedCustody = vault.assetMint.equals(PublicKey.default)
      ? deriveCustodyAuthorityPda(vault.address, this.programId)[0]
      : deriveTokenCustodyPda(vault.address, this.programId)[0];
    if (!expectedCustody.equals(vault.custodyAccount)) {
      throw new Error(`Vault ${vault.address.toBase58()} has a non-canonical custody account`);
    }
  }
}

function flattenAccounts(accounts: RuntimeIdlAccount[]): RuntimeIdlAccount[] {
  return accounts.flatMap((account) => account.accounts ? flattenAccounts(account.accounts) : [account]);
}

function decodeStatus(status: Record<string, Record<string, never>>): PersistedVaultStatus {
  const value = Object.keys(status)[0];
  if (value === "active" || value === "grace" || value === "claimed" || value === "cancelled") {
    return value;
  }
  throw new Error(`Unknown vault status ${value ?? "<empty>"}`);
}

function positiveAmount(value: IntegerInput): bigint {
  const amount = u64(value, "amount");
  if (amount === 0n) throw new RangeError("amount must be positive");
  return amount;
}

function validateSchedule(
  inactivityInput: IntegerInput,
  graceInput: IntegerInput,
): { inactivityPeriod: bigint; gracePeriod: bigint } {
  const inactivityPeriod = i64(inactivityInput, "inactivityPeriod");
  const gracePeriod = i64(graceInput, "gracePeriod");
  if (inactivityPeriod < MIN_INACTIVITY_PERIOD || inactivityPeriod > MAX_INACTIVITY_PERIOD) {
    throw new RangeError("inactivityPeriod is outside the on-chain bounds");
  }
  if (gracePeriod < MIN_GRACE_PERIOD || gracePeriod > MAX_GRACE_PERIOD) {
    throw new RangeError("gracePeriod is outside the on-chain bounds");
  }
  i64(inactivityPeriod + gracePeriod, "schedule");
  return { inactivityPeriod, gracePeriod };
}

function assertIdentity(label: string, actual: PublicKey, expected: PublicKey): void {
  if (!actual.equals(expected)) {
    throw new Error(`Supplied ${label} does not match the vault`);
  }
}

function transaction(feePayer: PublicKey, instructions: TransactionInstruction[]): Transaction {
  const tx = new Transaction({ feePayer });
  tx.add(...instructions);
  return tx;
}

export function createVaultClient(connection: Connection, options?: VaultClientOptions): VaultClient {
  return new VaultClient(connection, options);
}
