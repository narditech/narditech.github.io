---
title: "Post-Quantum Crypto Custody, part 3: dual-signed hybrid custody and commit-and-migrate state machines"
slug: pqc-crypto-custody-3-hybrid-migration
date: 2027-01-21
summary: "CLASSICAL_ONLY to HYBRID_MIGRATING to PQC_ONLY, with CommitPayload, ActivatePayload, SignHybrid, integer minor-unit balances, monotonic nonces, and atomic ledger updates."
series: pqc-crypto-custody-lab
part: 3
repo: https://github.com/narditech/pqc-crypto-custody-lab
---

## Migration is a state machine, not a flag

A wallet that can spend with either a classical signature or a PQC signature has not migrated. An attacker who can still use the classical key will. [pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab) therefore makes the spend policy a function of wallet state. `internal/custody/wallet.go` names three states, and the transitions are monotonic:

```go
StateClassicalOnly   State = "CLASSICAL_ONLY"
StateHybridMigrating State = "HYBRID_MIGRATING"
StatePQCOnly         State = "PQC_ONLY"
```

There is no path back. `Wallet` holds an integer minor-unit `Balance`, a monotonic `Nonce`, the classical public key, an optional PQC commitment, the PQC public key, and `ClassicalRevoked`.

## Commit, then activate

Commit-and-migrate is two transactions.

1. While still `CLASSICAL_ONLY`, the wallet registers `SHA-256(pqc_public_key)`. `CommitPayload` in `internal/custody/tx.go` builds that 32-byte commitment. The commit is authorized by the classical key, because the PQC key is not yet on the spend path. After commit, spends are still classical. That window is intentional: operators who need hybrid immediately must activate in the same procedure.
2. Activation reveals the PQC public key, checks it against the commitment, and requires both signatures. `ActivatePayload` encodes the scheme name and the PQC public key. `applyActivate` in `internal/custody/ledger.go` hashes the revealed key and compares it to the stored commitment. A mismatch is `ErrCommitmentMismatch`. Success moves the wallet to `HYBRID_MIGRATING`.

```go
// CommitPayload builds the 32-byte commitment SHA-256(pqcPublicKey).
func CommitPayload(pqcPublicKey []byte) []byte {
	sum := sha256.Sum256(pqcPublicKey)
	return sum[:]
}
```

The commitment binds the future PQC key before it is used to spend. An attacker who later tries to activate a different PQC key fails the hash check.

## Dual-signed spends

Once the wallet is `HYBRID_MIGRATING`, `verifyAuth` calls `verifyHybrid`. Both the Ed25519 signature and the PQC signature must be present and valid over `Tx.SigningBytes`. A missing PQC signature is `ErrMissingPQC`. There is no classical fallback.

`SignHybrid` attaches both signatures:

```go
func SignHybrid(tx *Tx, classicalPriv, mldsaPriv []byte) error {
	if err := SignClassical(tx, classicalPriv); err != nil {
		return err
	}
	return SignPQC(tx, schemes.NameMLDSA65, mldsaPriv)
}
```

`SigningBytes` is the canonical preimage: domain `pqc-crypto-custody-lab/v1`, kind, from, to, amount, nonce, payload. Length prefixes prevent concatenation ambiguity. Signatures cover that preimage and are excluded from it.

Retirement is itself dual-signed. `applyRetire` requires `HYBRID_MIGRATING` and a valid hybrid authorization, then sets `ClassicalRevoked` and `PQC_ONLY`. After that, `verifyPQCOnly` requires the PQC signature. Classical material without a PQC signature is a downgrade.

## Integer balances, monotonic nonces, atomic apply

`Ledger.Apply` takes a mutex and either commits a full state change or leaves the ledger untouched. Failed transactions do not consume a nonce and do not move balances. `checkNonce` requires `Nonce+1`. A nonce less than or equal to the last accepted nonce is `ErrNonceReplay`. A skipped nonce is `ErrNonceOutOfOrder`.

Spends check positive amounts, distinct from/to, sufficient balance, and overflow before moving integer minor units. `OpenWallet` registers a `CLASSICAL_ONLY` wallet with a 32-byte Ed25519 public key. The custody engine uses Ed25519 as the classical key; ECDSA-P256 exists in the scheme table as a measurement baseline.

Transaction kinds are `spend`, `commit_pqc`, `activate_hybrid`, `retire_classical`, and `downgrade`. Any `downgrade` kind returns `ErrDowngrade`. The state never moves backward.

Part 4 walks through the guardrail tests that try to break these rules: stripped signatures, mixed valid/invalid hybrid signatures, nonce replay, classical spend after retirement, and concurrent spends under `-race`.

Next: part 4, fail-closed guardrails, anti-downgrade tests, and honest limits.
