import test from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import {
  activationEligibleAt,
  claimableAt,
  effectiveStatus,
  type VaultAccount,
} from "../src/index.js";

function vault(overrides: Partial<VaultAccount> = {}): VaultAccount {
  return {
    address: Keypair.generate().publicKey,
    version: 0,
    bump: 1,
    status: "active",
    owner: Keypair.generate().publicKey,
    beneficiary: Keypair.generate().publicKey,
    assetMint: PublicKey.default,
    custodyAccount: Keypair.generate().publicKey,
    createdAt: 1_000n,
    lastCheckIn: 1_000n,
    inactivityPeriod: 120n,
    gracePeriod: 60n,
    activationStartedAt: null,
    claimedAt: null,
    vaultNonce: 1n,
    ...overrides,
  };
}

test("derives activation and claim boundaries without persisting Claimable", () => {
  const account = vault({ status: "grace", activationStartedAt: 1_120n });
  assert.equal(activationEligibleAt(account), 1_120n);
  assert.equal(claimableAt(account), 1_180n);
  assert.equal(effectiveStatus(account, 1_179n), "grace");
  assert.equal(effectiveStatus(account, 1_180n), "claimable");
});

test("keeps terminal and active persisted states effective", () => {
  assert.equal(effectiveStatus(vault({ status: "active" }), 99_999n), "active");
  assert.equal(effectiveStatus(vault({ status: "claimed" }), 99_999n), "claimed");
  assert.equal(claimableAt(vault()), null);
});
