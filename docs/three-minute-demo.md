# Three-minute V0 demo script

Use a pre-funded devnet setup and a vault whose deadline is roughly 90 seconds
after the talk begins. Keep terminal output and explorer links ready; do not
claim privacy or mainnet readiness.

## 0:00–0:30 — Promise

“This is a time-locked SOL vault. The depositor chooses a recipient and an
on-chain deadline. After that deadline anyone can trigger delivery, but nobody
can redirect it.”

Show the deployment evidence: devnet cluster, program ID, vault PDA, depositor,
recipient, unlock timestamp, and amount.

## 0:30–1:05 — Lock and inspect

Show the successful create/fund signature and inspect the vault state through
RPC. Point out that the recipient did not need to sign and that authorization is
enforced by the program, not the page.

## 1:05–1:35 — Adversarial early call

Use the separate third-party caller keypair to submit release before the
deadline. Show that the transaction fails and that vault state and recipient
balance are unchanged (excluding the caller's fee).

“Client clocks are irrelevant; the program checks Solana's Clock sysvar.”

## 1:35–2:25 — Permissionless release

Once RPC reports the deadline reached, submit release from the same third-party
caller. Show the confirmed signature, recipient balance increase, and
released/closed vault state.

“The caller paid the fee and triggered progress, but the stored recipient got the
funds.”

## 2:25–2:45 — Replay defense

Submit release again. Show the expected failure and unchanged recipient balance.

## 2:45–3:00 — Boundaries

“This is devnet V0: public SOL, no cancellation, no guaranteed scheduler, and not
an audit. Confidential Transfers are a separate feature-flagged experiment. We
will only claim that path if a pinned devnet test proves a PDA-controlled vault
can release without an owner's encryption secrets.”

## Demo recovery

- If confirmation stalls, show the previously saved signature and verify state
  via a second RPC endpoint.
- If the deadline is missed early, use a second pre-seeded vault.
- If an expected rejection succeeds, stop; do not narrate around a security
  failure.
