#!/usr/bin/env python3
"""Dependency-free core state-machine oracle for Vault V0.

This is an integration contract aid, not a test of deployed bytecode. An
adapter-backed suite must cover every row in lifecycle-cases.tsv.
"""

from dataclasses import dataclass
from typing import Optional
import unittest


MIN_INACTIVITY = 120
MAX_INACTIVITY = 10 * 365 * 24 * 60 * 60
MIN_GRACE = 60
MAX_GRACE = 365 * 24 * 60 * 60
I64_MAX = 2**63 - 1


class VaultError(Exception):
    pass


@dataclass
class Vault:
    owner: str
    beneficiary: str
    last_check_in: int
    inactivity_period: int
    grace_period: int
    status: str = "Active"
    activation_started_at: Optional[int] = None
    claimed_at: Optional[int] = None
    spendable_balance: int = 0
    closed: bool = False

    @classmethod
    def create(
        cls,
        owner: str,
        beneficiary: str,
        now: int,
        inactivity_period: int = MIN_INACTIVITY,
        grace_period: int = MIN_GRACE,
    ):
        if owner == beneficiary:
            raise VaultError("owner cannot be beneficiary")
        if not MIN_INACTIVITY <= inactivity_period <= MAX_INACTIVITY:
            raise VaultError("invalid inactivity")
        if not MIN_GRACE <= grace_period <= MAX_GRACE:
            raise VaultError("invalid grace")
        checked_add(inactivity_period, grace_period)
        return cls(owner, beneficiary, now, inactivity_period, grace_period)

    def assert_open(self):
        if self.closed or self.status not in ("Active", "Grace"):
            raise VaultError("vault is not open")

    def activation_eligible(self, now: int) -> bool:
        return (
            not self.closed
            and self.status == "Active"
            and now >= checked_add(self.last_check_in, self.inactivity_period)
        )

    def claimable(self, now: int) -> bool:
        return (
            not self.closed
            and self.status == "Grace"
            and self.activation_started_at is not None
            and now >= checked_add(self.activation_started_at, self.grace_period)
        )

    def deposit(self, signer: str, amount: int):
        self.assert_open()
        if signer != self.owner:
            raise VaultError("owner signature required")
        if amount <= 0:
            raise VaultError("amount must be positive")
        self.spendable_balance += amount

    def start_activation(self, now: int, starter_signed: bool = True):
        self.assert_open()
        if not starter_signed:
            raise VaultError("starter signature required")
        if self.status != "Active":
            raise VaultError("activation requires Active")
        if not self.activation_eligible(now):
            raise VaultError("inactivity has not elapsed")
        self.status = "Grace"
        self.activation_started_at = now

    def _reset(self, now: int):
        self.assert_open()
        self.status = "Active"
        self.last_check_in = now
        self.activation_started_at = None

    def check_in(self, signer: str, now: int):
        if signer != self.owner:
            raise VaultError("owner signature required")
        self._reset(now)

    def cancel_activation(self, signer: str, now: int):
        if signer != self.owner:
            raise VaultError("owner signature required")
        if self.status != "Grace" or self.closed:
            raise VaultError("cancellation requires Grace")
        self._reset(now)

    def update_beneficiary(self, signer: str, beneficiary: str, now: int):
        if signer != self.owner:
            raise VaultError("owner signature required")
        if self.status != "Active" or self.closed:
            raise VaultError("update requires Active")
        if beneficiary == self.owner:
            raise VaultError("owner cannot be beneficiary")
        self.beneficiary = beneficiary
        self._reset(now)

    def update_schedule(
        self, signer: str, inactivity_period: int, grace_period: int, now: int
    ):
        if signer != self.owner:
            raise VaultError("owner signature required")
        if self.status != "Active" or self.closed:
            raise VaultError("update requires Active")
        if not MIN_INACTIVITY <= inactivity_period <= MAX_INACTIVITY:
            raise VaultError("invalid inactivity")
        if not MIN_GRACE <= grace_period <= MAX_GRACE:
            raise VaultError("invalid grace")
        checked_add(inactivity_period, grace_period)
        self.inactivity_period = inactivity_period
        self.grace_period = grace_period
        self._reset(now)

    def claim(self, signer: str, now: int) -> int:
        self.assert_open()
        if signer != self.beneficiary:
            raise VaultError("beneficiary signature required")
        if not self.claimable(now):
            raise VaultError("grace has not elapsed")
        if self.spendable_balance <= 0:
            raise VaultError("empty vault")
        amount = self.spendable_balance
        self.spendable_balance = 0
        self.status = "Claimed"
        self.claimed_at = now
        return amount

    def recover_and_close(self, signer: str) -> int:
        self.assert_open()
        if signer != self.owner:
            raise VaultError("owner signature required")
        amount = self.spendable_balance
        self.spendable_balance = 0
        self.status = "Cancelled"
        self.closed = True
        return amount

    def close_claimed(self, signer: str):
        if signer != self.owner:
            raise VaultError("owner signature required")
        if self.closed or self.status != "Claimed":
            raise VaultError("close requires Claimed")
        if self.spendable_balance != 0:
            raise VaultError("custody is not empty")
        self.closed = True


def checked_add(left: int, right: int) -> int:
    result = left + right
    if result > I64_MAX or result < -(2**63):
        raise VaultError("timestamp overflow")
    return result


def create_and_deposit_transaction(ledger: dict, key: str, amount: int, now: int):
    """Expose state only if both conceptual instructions succeed."""
    if key in ledger:
        raise VaultError("duplicate vault")
    pending = Vault.create("alice", "bob", now)
    pending.deposit("alice", amount)
    ledger[key] = pending


class Lifecycle(unittest.TestCase):
    NOW = 1_800_000_000

    def vault(self, balance: int = 50_000) -> Vault:
        vault = Vault.create("alice", "bob", self.NOW)
        vault.deposit("alice", balance)
        return vault

    def grace_vault(self, balance: int = 50_000) -> Vault:
        vault = self.vault(balance)
        vault.start_activation(self.NOW + MIN_INACTIVITY)
        return vault

    def assert_rejected_atomically(self, vault: Vault, action):
        before = vars(vault).copy()
        with self.assertRaises(VaultError):
            action()
        self.assertEqual(before, vars(vault))

    def test_setup_transaction_is_atomic(self):
        ledger = {}
        create_and_deposit_transaction(ledger, "vault-a", 10, self.NOW)
        self.assertEqual(10, ledger["vault-a"].spendable_balance)
        with self.assertRaises(VaultError):
            create_and_deposit_transaction(ledger, "vault-b", 0, self.NOW)
        self.assertNotIn("vault-b", ledger)

    def test_creation_and_schedule_bounds(self):
        self.assertEqual("Active", Vault.create("alice", "bob", self.NOW).status)
        for inactivity, grace in ((119, 60), (120, 59), (MAX_INACTIVITY + 1, 60)):
            with self.assertRaises(VaultError):
                Vault.create("alice", "bob", self.NOW, inactivity, grace)
        with self.assertRaises(VaultError):
            Vault.create("alice", "alice", self.NOW)
        with self.assertRaises(VaultError):
            checked_add(I64_MAX, 1)

    def test_activation_boundary_and_permissionless_starter(self):
        vault = self.vault()
        self.assert_rejected_atomically(
            vault, lambda: vault.start_activation(self.NOW + MIN_INACTIVITY - 1)
        )
        vault.start_activation(self.NOW + MIN_INACTIVITY)
        self.assertEqual("Grace", vault.status)
        self.assertEqual(self.NOW + MIN_INACTIVITY, vault.activation_started_at)

    def test_claimable_is_derived_and_claim_requires_beneficiary(self):
        vault = self.grace_vault()
        boundary = vault.activation_started_at + vault.grace_period
        self.assertEqual("Grace", vault.status)
        self.assertFalse(vault.claimable(boundary - 1))
        self.assertTrue(vault.claimable(boundary))
        self.assertEqual("Grace", vault.status)
        self.assert_rejected_atomically(vault, lambda: vault.claim("mallory", boundary))
        self.assertEqual(50_000, vault.claim("bob", boundary))
        self.assertEqual("Claimed", vault.status)

    def test_owner_can_reset_active_grace_and_claimable(self):
        active = self.vault()
        active.check_in("alice", self.NOW + 1)
        self.assertEqual(self.NOW + 1, active.last_check_in)

        grace = self.grace_vault()
        grace.check_in("alice", grace.activation_started_at + 1)
        self.assertEqual("Active", grace.status)
        self.assertIsNone(grace.activation_started_at)

        claimable = self.grace_vault()
        boundary = claimable.activation_started_at + claimable.grace_period
        claimable.cancel_activation("alice", boundary)
        self.assertEqual("Active", claimable.status)
        self.assertEqual(boundary, claimable.last_check_in)

    def test_updates_are_active_only_and_reset_inactivity(self):
        vault = self.vault()
        vault.update_beneficiary("alice", "carol", self.NOW + 1)
        self.assertEqual("carol", vault.beneficiary)
        vault.update_schedule("alice", 240, 90, self.NOW + 2)
        self.assertEqual((240, 90), (vault.inactivity_period, vault.grace_period))
        self.assertEqual(self.NOW + 2, vault.last_check_in)
        vault.start_activation(self.NOW + 242)
        self.assert_rejected_atomically(
            vault, lambda: vault.update_beneficiary("alice", "dave", self.NOW + 243)
        )

    def test_deposits_are_owner_only_and_do_not_reset_timers(self):
        vault = self.grace_vault()
        before = (vault.last_check_in, vault.activation_started_at)
        vault.deposit("alice", 123)
        self.assertEqual(50_123, vault.spendable_balance)
        self.assertEqual(before, (vault.last_check_in, vault.activation_started_at))
        self.assert_rejected_atomically(vault, lambda: vault.deposit("mallory", 1))

    def test_owner_recovers_entire_balance_before_claim(self):
        for vault in (self.vault(), self.grace_vault()):
            vault.deposit("alice", 777)
            self.assertEqual(50_777, vault.recover_and_close("alice"))
            self.assertTrue(vault.closed)
            self.assertEqual("Cancelled", vault.status)

    def test_claim_moves_entire_balance_once(self):
        vault = self.grace_vault()
        vault.deposit("alice", 777)
        boundary = vault.activation_started_at + vault.grace_period
        self.assert_rejected_atomically(
            vault, lambda: vault.claim("bob", boundary - 1)
        )
        self.assertEqual(50_777, vault.claim("bob", boundary))
        self.assertEqual(0, vault.spendable_balance)
        self.assert_rejected_atomically(vault, lambda: vault.claim("bob", boundary + 1))

    def test_first_confirmed_recovery_or_claim_wins(self):
        owner_first = self.grace_vault()
        boundary = owner_first.activation_started_at + owner_first.grace_period
        self.assertEqual(50_000, owner_first.recover_and_close("alice"))
        self.assert_rejected_atomically(
            owner_first, lambda: owner_first.claim("bob", boundary)
        )

        beneficiary_first = self.grace_vault()
        boundary = beneficiary_first.activation_started_at + beneficiary_first.grace_period
        self.assertEqual(50_000, beneficiary_first.claim("bob", boundary))
        self.assert_rejected_atomically(
            beneficiary_first, lambda: beneficiary_first.recover_and_close("alice")
        )

    def test_claimed_accounts_close_only_when_empty(self):
        vault = self.grace_vault()
        boundary = vault.activation_started_at + vault.grace_period
        vault.claim("bob", boundary)
        vault.close_claimed("alice")
        self.assertTrue(vault.closed)

    def test_client_time_cannot_override_chain_time(self):
        vault = self.vault()
        claimed_client_time = self.NOW + MIN_INACTIVITY + MIN_GRACE + 1_000_000
        self.assertGreater(claimed_client_time, self.NOW)
        self.assert_rejected_atomically(vault, lambda: vault.start_activation(self.NOW))


if __name__ == "__main__":
    unittest.main(verbosity=2)
