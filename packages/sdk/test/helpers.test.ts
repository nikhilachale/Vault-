import test from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@solana/web3.js";
import {
  VAULT_ERRORS,
  deriveCustodyAuthorityPda,
  deriveTokenCustodyPda,
  deriveVaultPda,
  mapVaultError,
  resolveRpcConfig,
  u64Seed,
} from "../src/index.js";

test("derives every canonical PDA and uses a little-endian u64 nonce", () => {
  const owner = Keypair.generate().publicKey;
  assert.equal(u64Seed(0x0102n).toString("hex"), "0201000000000000");
  const [vault] = deriveVaultPda(owner, 0x0102n);
  const [authority] = deriveCustodyAuthorityPda(vault);
  const [custody] = deriveTokenCustodyPda(vault);
  assert.ok(!authority.equals(custody));
  assert.deepEqual(deriveVaultPda(owner, 0x0102n), deriveVaultPda(owner, 0x0102n));
});

test("maps Anchor custom errors to readable stable messages", () => {
  assert.equal(VAULT_ERRORS.length, 17);
  const error = mapVaultError(new Error("Transaction failed: custom program error: 0x1777"));
  assert.equal(error.code, 6007);
  assert.equal(error.programError, "InactivityPeriodNotElapsed");
  assert.match(error.message, /not elapsed/i);
});

test("resolves localnet, devnet, and custom RPC configurations", () => {
  assert.equal(resolveRpcConfig("localnet").endpoint, "http://127.0.0.1:8899");
  assert.match(resolveRpcConfig("devnet").endpoint, /devnet/);
  assert.deepEqual(resolveRpcConfig({ endpoint: "https://rpc.example.test", commitment: "processed" }), {
    cluster: "custom",
    endpoint: "https://rpc.example.test",
    commitment: "processed",
  });
  assert.throws(() => resolveRpcConfig("custom"), /endpoint is required/);
});
