import test from "node:test";
import assert from "node:assert/strict";
import { BorshInstructionCoder } from "@coral-xyz/anchor";
import { Connection, Keypair, SystemProgram } from "@solana/web3.js";
import {
  VaultClient,
  deriveCustodyAuthorityPda,
  deriveVaultPda,
  loadVaultAnchorIdl,
} from "../src/index.js";

const connection = new Connection("http://127.0.0.1:8899", "confirmed");
const coder = new BorshInstructionCoder(loadVaultAnchorIdl());

test("bundles separate SOL create and deposit instructions in order", async () => {
  const owner = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const client = new VaultClient(connection);
  const bundle = await client.buildCreateAndDeposit({
    asset: "sol",
    owner,
    beneficiary,
    vaultNonce: 42n,
    amount: 5_000n,
    inactivityPeriod: 120n,
    gracePeriod: 60n,
  });

  assert.equal(bundle.instructions.length, 2);
  assert.equal(bundle.transaction.instructions.length, 2);
  assert.deepEqual(bundle.instructions.map((ix) => coder.decode(ix.data)?.name), ["createVault", "deposit"]);
  assert.ok(bundle.transaction.feePayer?.equals(owner));
  assert.equal(bundle.tokenProgram, null);

  const [expectedVault] = deriveVaultPda(owner, 42n);
  const [expectedCustody] = deriveCustodyAuthorityPda(expectedVault);
  assert.ok(bundle.vault.equals(expectedVault));
  assert.ok(bundle.custody.equals(expectedCustody));

  const createKeys = bundle.instructions[0]!.keys;
  assert.deepEqual(
    createKeys.map((key) => [key.pubkey.toBase58(), key.isSigner, key.isWritable]),
    [
      [owner.toBase58(), true, true],
      [beneficiary.toBase58(), false, false],
      [expectedVault.toBase58(), false, true],
      [expectedCustody.toBase58(), false, true],
      [SystemProgram.programId.toBase58(), false, false],
    ],
  );
});

test("builds permissionless activation and owner-only lifecycle instructions from the IDL", () => {
  const client = new VaultClient(connection);
  const starter = Keypair.generate().publicKey;
  const owner = Keypair.generate().publicKey;
  const vault = Keypair.generate().publicKey;

  const activation = client.buildStartActivation({ starter, vault });
  assert.equal(coder.decode(activation.data)?.name, "startActivation");
  assert.deepEqual(activation.keys.map((key) => [key.isSigner, key.isWritable]), [[true, false], [false, true]]);

  assert.equal(coder.decode(client.buildCheckIn({ owner, vault }).data)?.name, "checkIn");
  assert.equal(coder.decode(client.buildCancelActivation({ owner, vault }).data)?.name, "cancelActivation");
  assert.equal(
    coder.decode(client.buildUpdateSchedule({ owner, vault, inactivityPeriod: 120n, gracePeriod: 60n }).data)?.name,
    "updateSchedule",
  );
});

test("rejects create inputs outside exact on-chain bounds", async () => {
  const owner = Keypair.generate().publicKey;
  const beneficiary = Keypair.generate().publicKey;
  const client = new VaultClient(connection);
  await assert.rejects(() => client.buildCreateAndDeposit({
    asset: "sol",
    owner,
    beneficiary,
    vaultNonce: 0n,
    amount: 0n,
    inactivityPeriod: 120n,
    gracePeriod: 60n,
  }), /amount must be positive/);
  await assert.rejects(() => client.buildCreateAndDeposit({
    asset: "sol",
    owner,
    beneficiary,
    vaultNonce: 0n,
    amount: 1n,
    inactivityPeriod: 119n,
    gracePeriod: 60n,
  }), /outside the on-chain bounds/);
});
