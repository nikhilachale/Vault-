import assert from "node:assert/strict";
import test from "node:test";
import { canAct, displayStatus, formatAssetAmount, parseSolAmount, type ChainVault } from "../lib/vault-model";

const OWNER_FIXTURE = "Owner111111111111111111111111111111111111111";
const BENEFICIARY_FIXTURE = "Beneficiary111111111111111111111111111111111";

function vault(overrides: Partial<ChainVault> = {}): ChainVault {
  return {
    address: "Vault111111111111111111111111111111111111111",
    owner: OWNER_FIXTURE,
    beneficiary: BENEFICIARY_FIXTURE,
    asset: { kind: "sol", decimals: 9, symbol: "SOL" },
    amount: BigInt(2_500_000_000),
    status: "active",
    effectiveStatus: "active",
    createdAt: 900,
    lastCheckInAt: 1_000,
    inactivityPeriodSeconds: 120,
    gracePeriodSeconds: 60,
    activationEligibleAt: 1_120,
    claimableAt: null,
    activationStartedAt: null,
    claimedAt: null,
    ...overrides,
  };
}

test("SDK-provided activation eligibility enables the permissionless trigger", () => {
  const eligible = vault({ effectiveStatus: "activation-eligible" });
  assert.equal(displayStatus(eligible), "activation-eligible");
  assert.equal(canAct("startActivation", eligible, "UnrelatedSigner"), true);
  assert.equal(canAct("claim", eligible, BENEFICIARY_FIXTURE), false);
});

test("SDK-provided Grace and Claimable states preserve signer roles", () => {
  const grace = vault({ status: "grace", effectiveStatus: "grace", activationStartedAt: 2_000, claimableAt: 2_060 });
  assert.equal(canAct("recover", grace, OWNER_FIXTURE), true);
  const claimable = { ...grace, effectiveStatus: "claimable" as const };
  assert.equal(canAct("claim", claimable, BENEFICIARY_FIXTURE), true);
  assert.equal(canAct("claim", claimable, OWNER_FIXTURE), false);
});

test("SOL parsing is exact and rejects invalid production input", () => {
  assert.equal(parseSolAmount("2.500000001"), BigInt(2_500_000_001));
  assert.equal(formatAssetAmount(vault()), "2.5");
  assert.throws(() => parseSolAmount("0"));
  assert.throws(() => parseSolAmount("1.0000000001"));
});
