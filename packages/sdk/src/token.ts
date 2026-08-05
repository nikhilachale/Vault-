import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddressSync,
  getExtensionTypes,
  getMint,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  type ExtensionType,
} from "@solana/spl-token";
import {
  type Commitment,
  type Connection,
  PublicKey,
} from "@solana/web3.js";
import type { PublicKeyInput } from "./pdas.js";
import { publicKey } from "./pdas.js";

export type SupportedTokenProgram = typeof TOKEN_PROGRAM_ID | typeof TOKEN_2022_PROGRAM_ID;

export interface ResolvedMint {
  mint: PublicKey;
  tokenProgram: PublicKey;
  decimals: number;
  extensions: ExtensionType[];
}

export async function resolveMint(
  connection: Connection,
  mintInput: PublicKeyInput,
  commitment: Commitment = "confirmed",
): Promise<ResolvedMint> {
  const mint = publicKey(mintInput);
  const accountInfo = await connection.getAccountInfo(mint, commitment);
  if (!accountInfo) throw new Error(`Mint account ${mint.toBase58()} does not exist`);
  const tokenProgram = accountInfo.owner;
  if (!tokenProgram.equals(TOKEN_PROGRAM_ID) && !tokenProgram.equals(TOKEN_2022_PROGRAM_ID)) {
    throw new Error(`Mint ${mint.toBase58()} is not owned by SPL Token or Token-2022`);
  }
  const mintAccount = await getMint(connection, mint, commitment, tokenProgram);
  const extensions = getExtensionTypes(mintAccount.tlvData);
  if (tokenProgram.equals(TOKEN_2022_PROGRAM_ID) && extensions.length > 0) {
    throw new Error(
      `Token-2022 mint ${mint.toBase58()} uses extensions (${extensions.join(", ")}); only conventional extension-free Token-2022 mints are supported`,
    );
  }
  return { mint, tokenProgram, decimals: mintAccount.decimals, extensions };
}

export interface ResolveTokenAccountArgs {
  connection: Connection;
  mint: PublicKeyInput;
  authority: PublicKeyInput;
  tokenProgram: PublicKeyInput;
  tokenAccount?: PublicKeyInput;
  allowOwnerOffCurve?: boolean;
  commitment?: Commitment;
  requireExisting?: boolean;
}

export async function resolveTokenAccount(args: ResolveTokenAccountArgs): Promise<PublicKey> {
  const mint = publicKey(args.mint);
  const authority = publicKey(args.authority);
  const tokenProgram = publicKey(args.tokenProgram);
  if (!tokenProgram.equals(TOKEN_PROGRAM_ID) && !tokenProgram.equals(TOKEN_2022_PROGRAM_ID)) {
    throw new Error("Unsupported token program");
  }
  const tokenAccount = args.tokenAccount
    ? publicKey(args.tokenAccount)
    : getAssociatedTokenAddressSync(
        mint,
        authority,
        args.allowOwnerOffCurve ?? false,
        tokenProgram,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      );

  if (args.requireExisting ?? true) {
    const decoded = await getAccount(
      args.connection,
      tokenAccount,
      args.commitment ?? "confirmed",
      tokenProgram,
    );
    if (!decoded.mint.equals(mint)) {
      throw new Error(`Token account ${tokenAccount.toBase58()} has the wrong mint`);
    }
    if (!decoded.owner.equals(authority)) {
      throw new Error(`Token account ${tokenAccount.toBase58()} has the wrong authority`);
    }
  }
  return tokenAccount;
}

export { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID };
