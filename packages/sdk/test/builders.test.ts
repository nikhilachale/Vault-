import test from "node:test";
import assert from "node:assert/strict";
import { buildCheckIn, buildClaim, buildCreateVault, claimableAt, TIMER_SECONDS } from "../src/index.js";

test("builds IDL-ready instruction descriptions", () => {
  assert.deepEqual(buildCheckIn({ owner: "owner", vault: "vault" }).accounts, { owner: "owner", vault: "vault" });
  assert.equal(buildClaim({ beneficiary: "ben", vault: "vault", destination: "ata" }).kind, "claim");
  assert.equal(buildCreateVault({ owner: "o", beneficiary: "b", mint: "m", amount: 5n, inactivityPeriodSeconds: 120 }).data.amount, 5n);
});
test("rejects invalid vault inputs", () => {
  assert.throws(() => buildCreateVault({ owner: "", beneficiary: "b", mint: "m", amount: 0n, inactivityPeriodSeconds: -1 }));
});
test("calculates activation boundary", () => {
  assert.equal(claimableAt({ lastCheckInAt: 100, inactivityPeriodSeconds: TIMER_SECONDS["demo-2m"] }), 220);
});
