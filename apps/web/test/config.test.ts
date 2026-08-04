import assert from "node:assert/strict";
import test from "node:test";
import { configForCluster, explorerUrl, initialChainConfig } from "../lib/config";

test("environment config and cluster switches select an explicit RPC", () => {
  const configured = initialChainConfig({ NEXT_PUBLIC_SOLANA_CLUSTER: "custom", NEXT_PUBLIC_SOLANA_RPC_URL: "https://rpc.fixture.invalid", NEXT_PUBLIC_VAULT_PROGRAM_ID: "ProgramFixture" });
  assert.deepEqual(configured, { cluster: "custom", rpcUrl: "https://rpc.fixture.invalid", programId: "ProgramFixture" });
  assert.equal(configForCluster("devnet", configured).rpcUrl, "https://api.devnet.solana.com");
});

test("custom explorer links retain the configured RPC", () => {
  const config = { cluster: "custom" as const, rpcUrl: "http://127.0.0.1:8899", programId: "ProgramFixture" };
  assert.equal(explorerUrl("SignatureFixture", config, "tx"), "https://explorer.solana.com/tx/SignatureFixture?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899");
});
