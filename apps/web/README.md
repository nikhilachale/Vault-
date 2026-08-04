# Web chain integration

The web app connects to an injected Solana wallet (Phantom-compatible), keeps cluster/RPC/program configuration explicit, and delegates every protocol account, instruction, transaction, confirmation, and discovery concern to `@vault/sdk` through `lib/sdk-adapter.ts`.

## Required SDK surface

Phase 4 expects `@vault/sdk` to export:

```ts
createVaultWebClient({ rpcUrl, programId, commitment: "confirmed", wallet })
```

This is intentionally distinct from Phase 3's unsigned `createVaultClient(connection)` factory. The returned connected client must implement the `VaultSdkClient` interface in `lib/sdk-adapter.ts`:

- `discoverVaults({ wallet, includeHistory: true })`, returning exact decoded vaults plus a chain-derived Unix timestamp and SDK-derived `activationEligibleAt`, `claimableAt`, and `effectiveStatus`;
- atomic `createAndDepositSol`;
- `checkIn`, permissionless `startActivation`, owner `cancelActivation`, `updateBeneficiary`, `updateSchedule`, and `cancelAndRefund`;
- beneficiary `claim`;
- a submitted-signature callback followed by a promise that resolves only after `confirmed` commitment.

The adapter is deliberately small. Until that export lands, the UI reports the missing SDK dependency and does not build fallback instructions or derive protocol accounts. This keeps program seed/account logic in one package.

Historical discovery must account for closed cancelled vault accounts (for example by scanning and decoding program events/signatures). Current accounts alone cannot produce complete cancelled history.

## Program dependencies

The UI models the currently implemented program lifecycle: persisted `Active`,
`Grace`, and `Claimed`, with `activation-eligible` derived when inactivity
elapses and `claimable` derived when grace elapses. `Cancelled` is an indexed
close-event history label, not persisted account state. These labels use the
SDK-provided chain timestamp for presentation. Only the program’s Solana Clock
checks authorize a transaction.

Set configuration with `.env.local` based on `.env.example`, or choose a cluster/RPC in the header. The configured program ID must actually be deployed on that cluster.

```bash
npm run typecheck -w @vault/web
npm run test -w @vault/web
npm run build -w @vault/web
```
