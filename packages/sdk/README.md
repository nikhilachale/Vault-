# `@vault/sdk`

IDL-backed client for the Vault V0 Anchor program. It exposes exact account decoding,
canonical PDA derivation, lifecycle helpers, discovery queries, unsigned instruction
builders, token-account resolution, readable errors, and localnet/devnet/custom RPC
configuration.

Creation deliberately returns two instructions in one unsigned transaction:
`create_vault`/`create_token_vault`, followed by `deposit`/`deposit_token`. The SDK
does not sign, submit, or create user token accounts. A caller wallet owns transaction
approval and submission; token source, destination, and refund accounts must already
exist.

```ts
import { createVaultClient, createVaultConnection } from "@vault/sdk";

const client = createVaultClient(createVaultConnection("devnet"));
const bundle = await client.buildCreateAndDeposit({
  asset: "sol",
  owner,
  beneficiary,
  vaultNonce: 7n,
  amount: 1_000_000_000n,
  inactivityPeriod: 2_592_000n,
  gracePeriod: 604_800n,
});

// bundle.transaction is unsigned and contains exactly create + deposit.
await wallet.sendTransaction(bundle.transaction, client.connection);
```

Token-2022 support is intentionally limited to conventional, extension-free mints.
SPL Token mints are supported normally. The SDK rejects other mint owners and does
not synthesize extension-specific remaining accounts.
