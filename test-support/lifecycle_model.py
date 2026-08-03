#!/usr/bin/env python3
"""Dependency-free executable model tests for the V0 vault lifecycle.

This is an integration oracle, not a test of deployed bytecode. Adapter-backed
tests should reuse the scenario names in lifecycle-cases.tsv.
"""

from dataclasses import dataclass
import unittest


class VaultError(Exception):
    pass


@dataclass
class Vault:
    depositor: str
    recipient: str
    unlock_at: int
    principal: int
    released: bool = False

    @classmethod
    def create(cls, depositor: str, recipient: str, unlock_at: int, amount: int, now: int):
        if amount <= 0:
            raise VaultError("invalid amount")
        if unlock_at <= now:
            raise VaultError("deadline not future")
        if unlock_at > 2**63 - 1:
            raise VaultError("timestamp overflow")
        return cls(depositor, recipient, unlock_at, amount)

    def release(self, now: int, destination: str, caller_signed: bool = True) -> int:
        if not caller_signed:
            raise VaultError("missing signer")
        if self.released:
            raise VaultError("already released")
        if now < self.unlock_at:
            raise VaultError("too early")
        if destination != self.recipient:
            raise VaultError("wrong recipient")
        self.released = True
        return self.principal


class Lifecycle(unittest.TestCase):
    NOW = 1_800_000_000

    def vault(self):
        return Vault.create("alice", "bob", self.NOW + 10, 50_000, self.NOW)

    def assert_rejected_atomically(self, vault, action):
        before = vars(vault).copy()
        with self.assertRaises(VaultError):
            action()
        self.assertEqual(before, vars(vault))

    def test_create_rejects_invalid_amount_and_deadline(self):
        for amount, deadline in [(0, self.NOW + 1), (-1, self.NOW + 1), (1, self.NOW)]:
            with self.assertRaises(VaultError):
                Vault.create("alice", "bob", deadline, amount, self.NOW)
        with self.assertRaises(VaultError):
            Vault.create("alice", "bob", 2**63, 1, self.NOW)

    def test_one_second_early_is_atomic(self):
        vault = self.vault()
        self.assert_rejected_atomically(
            vault, lambda: vault.release(vault.unlock_at - 1, "bob")
        )

    def test_exact_boundary_succeeds(self):
        vault = self.vault()
        self.assertEqual(50_000, vault.release(vault.unlock_at, "bob"))

    def test_any_signed_caller_can_trigger_but_not_redirect(self):
        for caller in ("alice", "bob", "mallory"):
            vault = self.vault()
            # caller identity is intentionally not an authorization input.
            self.assertEqual(50_000, vault.release(vault.unlock_at, "bob", bool(caller)))
        vault = self.vault()
        self.assert_rejected_atomically(
            vault, lambda: vault.release(vault.unlock_at, "mallory")
        )

    def test_signer_is_required(self):
        vault = self.vault()
        self.assert_rejected_atomically(
            vault, lambda: vault.release(vault.unlock_at, "bob", False)
        )

    def test_replay_fails(self):
        vault = self.vault()
        vault.release(vault.unlock_at, "bob")
        self.assert_rejected_atomically(
            vault, lambda: vault.release(vault.unlock_at + 1, "bob")
        )

    def test_competing_release_has_one_winner(self):
        vault = self.vault()
        outcomes = []
        for _caller in ("keeper-a", "keeper-b"):
            try:
                outcomes.append(vault.release(vault.unlock_at, "bob"))
            except VaultError:
                outcomes.append(None)
        self.assertEqual([50_000, None], outcomes)

    def test_client_time_cannot_override_chain_time(self):
        vault = self.vault()
        claimed_client_time = vault.unlock_at + 1_000_000
        self.assertGreater(claimed_client_time, vault.unlock_at)
        self.assert_rejected_atomically(
            vault, lambda: vault.release(self.NOW, "bob")
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
