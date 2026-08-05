import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
import { loadVaultIdl, VAULT_ERRORS, VAULT_PROGRAM_ADDRESS } from "../src/index.js";

test("loads the complete generated Anchor IDL and supports custom deployments", async () => {
  const canonical = JSON.parse(await readFile(new URL("../idl/vault.json", import.meta.url), "utf8"));
  const runtime = loadVaultIdl();
  assert.equal(canonical.instructions.length, 15);
  assert.equal(canonical.accounts.length, 2);
  assert.equal(canonical.events.length, 11);
  assert.equal(canonical.errors.length, VAULT_ERRORS.length);
  assert.equal(canonical.address, VAULT_PROGRAM_ADDRESS);
  assert.equal(runtime.address, VAULT_PROGRAM_ADDRESS);
  assert.equal(runtime.instructions.length, canonical.instructions.length);

  const customProgram = Keypair.generate().publicKey;
  assert.equal(loadVaultIdl(customProgram).address, customProgram.toBase58());
  assert.notEqual(runtime.address, customProgram.toBase58());
});

test("matches every generated instruction and account discriminator", () => {
  const idl = loadVaultIdl();
  for (const instruction of idl.instructions) {
    assert.deepEqual(
      instruction.discriminator,
      discriminator(`global:${camelToSnake(instruction.name)}`),
      instruction.name,
    );
  }
  for (const account of idl.accounts) {
    const rustName = account.name.slice(0, 1).toUpperCase() + account.name.slice(1);
    assert.deepEqual(account.discriminator, discriminator(`account:${rustName}`), account.name);
  }
});

function discriminator(preimage: string): number[] {
  return [...createHash("sha256").update(preimage).digest().subarray(0, 8)];
}

function camelToSnake(value: string): string {
  return value.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`);
}
