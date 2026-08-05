import test from "node:test";
import assert from "node:assert/strict";
import { BorshAccountsCoder, BorshInstructionCoder } from "@coral-xyz/anchor";
import BN from "bn.js";
import { Connection, Keypair, PublicKey, type AccountInfo } from "@solana/web3.js";
import {
  VaultClient,
  VAULT_PROGRAM_ID,
  deriveCustodyAuthorityPda,
  deriveVaultPda,
  loadVaultAnchorIdl,
} from "../src/index.js";

test("round-trips the exact Anchor vault account layout and verifies canonical PDAs", async () => {
  const owner = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const [address, bump] = deriveVaultPda(owner, 9n);
  const [custody] = deriveCustodyAuthorityPda(address);
  const coder = new BorshAccountsCoder(loadVaultAnchorIdl());
  const data = await coder.encode("vault", {
    version: 0,
    bump,
    status: { grace: {} },
    owner,
    beneficiary,
    assetMint: PublicKey.default,
    custodyAccount: custody,
    createdAt: new BN(100),
    lastCheckIn: new BN(110),
    inactivityPeriod: new BN(120),
    gracePeriod: new BN(60),
    activationStartedAt: new BN(230),
    claimedAt: null,
    vaultNonce: new BN(9),
  });

  const client = new VaultClient(new Connection("http://127.0.0.1:8899"));
  const decoded = client.decodeVault(address, data);
  assert.equal(data.length, 189);
  assert.equal(decoded.status, "grace");
  assert.equal(decoded.activationStartedAt, 230n);
  assert.equal(decoded.claimedAt, null);
  assert.equal(decoded.vaultNonce, 9n);
  assert.ok(decoded.custodyAccount.equals(custody));
});

test("rejects data with an Anchor discriminator mismatch", () => {
  const client = new VaultClient(new Connection("http://127.0.0.1:8899"));
  assert.throws(() => client.decodeVault(Keypair.generate().publicKey, Buffer.alloc(197)), /discriminator/i);
});

test("discovers owner and beneficiary vaults at the exact account offsets", async () => {
  const owner = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const [address, bump] = deriveVaultPda(owner, 17n);
  const [custody] = deriveCustodyAuthorityPda(address);
  const data = await new BorshAccountsCoder(loadVaultAnchorIdl()).encode("vault", {
    version: 0,
    bump,
    status: { active: {} },
    owner,
    beneficiary,
    assetMint: PublicKey.default,
    custodyAccount: custody,
    createdAt: new BN(100),
    lastCheckIn: new BN(100),
    inactivityPeriod: new BN(120),
    gracePeriod: new BN(60),
    activationStartedAt: null,
    claimedAt: null,
    vaultNonce: new BN(17),
  });
  const filters: unknown[] = [];
  const account: AccountInfo<Buffer> = {
    data,
    executable: false,
    lamports: 1,
    owner: VAULT_PROGRAM_ID,
    rentEpoch: 0,
  };
  const connection = {
    getProgramAccounts: async (_programId: PublicKey, config: { filters: unknown[] }) => {
      filters.push(config.filters);
      return [{ pubkey: address, account }];
    },
  } as unknown as Connection;
  const client = new VaultClient(connection);

  assert.equal((await client.findByOwner(owner))[0]?.vaultNonce, 17n);
  assert.equal((await client.findByBeneficiary(beneficiary))[0]?.vaultNonce, 17n);
  assert.equal((filters[0] as { memcmp: { offset: number } }[])[1]?.memcmp.offset, 11);
  assert.equal((filters[1] as { memcmp: { offset: number } }[])[1]?.memcmp.offset, 43);
});

test("resolves decoded SOL custody for claim, recovery, and post-claim close builders", async () => {
  const owner = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const [address, bump] = deriveVaultPda(owner, 23n);
  const [custody] = deriveCustodyAuthorityPda(address);
  const data = await new BorshAccountsCoder(loadVaultAnchorIdl()).encode("vault", {
    version: 0,
    bump,
    status: { grace: {} },
    owner,
    beneficiary,
    assetMint: PublicKey.default,
    custodyAccount: custody,
    createdAt: new BN(100),
    lastCheckIn: new BN(100),
    inactivityPeriod: new BN(120),
    gracePeriod: new BN(60),
    activationStartedAt: new BN(220),
    claimedAt: null,
    vaultNonce: new BN(23),
  });
  const connection = {
    getAccountInfo: async () => ({
      data,
      executable: false,
      lamports: 1,
      owner: VAULT_PROGRAM_ID,
      rentEpoch: 0,
    }),
  } as unknown as Connection;
  const client = new VaultClient(connection);
  const instructionCoder = new BorshInstructionCoder(loadVaultAnchorIdl());

  const claim = await client.buildClaim({ beneficiary, vault: address });
  const recovery = await client.buildCancelAndClose({ owner, vault: address });
  const postClaimClose = await client.buildPostClaimClose({ owner, vault: address });
  assert.deepEqual(
    [claim, recovery, postClaimClose].map((instruction) => instructionCoder.decode(instruction.data)?.name),
    ["claim", "closeVault", "closeClaimedVault"],
  );
  assert.ok(claim.keys[2]?.pubkey.equals(custody));
  assert.ok(postClaimClose.keys[2]?.pubkey.equals(beneficiary));
  await assert.rejects(
    () => client.buildClaim({ beneficiary: Keypair.generate().publicKey, vault: address }),
    /does not match the vault/,
  );
});
