---
title: "Post-Quantum Crypto Custody, part 4: fail-closed guardrails, anti-downgrade tests, and honest limits"
slug: pqc-crypto-custody-4-guardrails-limits
date: 2027-01-22
summary: "Guardrail tests reject downgrade, stripped or truncated PQC signatures, mixed valid/invalid hybrid signatures, nonce replay, and classical spends after PQC_ONLY. Honest limits of the in-memory lab."
series: pqc-crypto-custody-lab
part: 4
repo: https://github.com/narditech/pqc-crypto-custody-lab
---

## Claims need tests that try to break them

Part 3 described a fail-closed verifier. [pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab) ships the evidence in `internal/custody/guardrails_test.go`. Each test constructs a transaction that a migrating wallet must reject, and a shared helper compares both wallets before and after, so a rejection that moved a balance or a nonce would fail the test. A failed check returns an error and leaves the ledger unchanged.

## Downgrade attacks rejected

`TestDowngradeClassicalOnlySpendRejectedInHybrid` migrates Alice to hybrid, then submits a classical-only spend. The ledger returns `ErrMissingPQC`. Alice's balance stays `1_000_000`.

`TestDowngradeClassicalOnlySpendRejectedInPQCOnly` retires the classical key, then submits a classical-only spend. The ledger returns `ErrDowngrade`.

`TestExplicitDowngradeTransitionRejected` submits `KindDowngrade` after hybrid activation and again after retirement. Both are rejected. The wallet stays in `HYBRID_MIGRATING` or `PQC_ONLY`. There is no signed path back to `CLASSICAL_ONLY`.

`TestActivateWithoutBothSignaturesRejected` tries to activate hybrid with only a classical signature. Activation is a migration ceremony, not a classical spend. The missing PQC signature fails closed.

## Stripped, truncated, and mixed signatures

`TestStrippedPQCSignatureRejected` builds a valid hybrid spend and sets `tx.PQCSig = nil`. The ledger returns `ErrMissingPQC`. Hybrid verification does not fall back to the classical half.

`TestTruncatedPQCSignatureRejected` cuts the PQC signature in half. The ledger returns `ErrBadSignature`. The nonce does not advance: commit and activate consumed nonces 1 and 2, and the failed spend leaves the nonce at 2.

`TestValidClassicalInvalidPQCFailsClosed` flips one byte of an otherwise valid PQC signature while leaving the classical signature intact. The ledger returns `ErrBadSignature`. Bob's balance stays 0. A valid classical signature cannot carry an invalid PQC signature through verification. That is the hybrid invariant.

## Replay, retirement, and concurrent spends

`TestNonceReplayRejected` applies a classical spend, then applies the same transaction again. The second apply is `ErrNonceReplay`. The balance moves once.

`TestOutOfOrderNonceRejected` submits nonce 3 when the next nonce is 1. The ledger returns `ErrNonceOutOfOrder`.

`TestRevokedClassicalKeyRejectedAfterPQCOnly` retires the classical key, then tries a classical-only spend. After `PQC_ONLY`, classical material without a PQC signature is a downgrade. A later classical-only spend is rejected.

`TestConcurrentSpendRace` launches 32 goroutines that apply the same signed spend. Exactly one succeeds. The other 31 return `ErrNonceReplay`. Alice's balance falls by 100, Bob's rises by 100, and the nonce is 1. The test is written to run under `go test -race`. The Makefile's `make test` target is `go test -race ./...`.

`TestInsufficientBalance` and `TestZeroAndNegativeAmountsRejected` cover the non-cryptographic fail-closed paths: an overspend and a non-positive amount leave balances unchanged.

## Honest limits

The lab is a reference implementation. Its gaps are part of the result.

- In-memory demo ledger. No persistence, no P2P, no mempool.
- Not connected to Bitcoin or Ethereum mainnet, testnet, or any custody vendor API. Transaction encoding is lab-specific.
- No HSM, secure element, or hardware-wallet firmware.
- No threshold / MPC PQC. Keys are ordinary process memory.
- Not a BIP-360 or EIP-7932 implementation. BIP-360 does not add post-quantum signatures, and EIP-7932 drafts a registry of signature algorithms. The migration states are the lab's own design.
- SLH-DSA in this lab is SHA2-128f, not the smaller SHA2-128s set.
- The 1 MB block model ignores headers, witness discounts, and aggregation. It is a size ratio, not a fee market.
- Timings are from one Linux/amd64 environment. They are not a production SLA.
- CIRCL and the Go standard library are used as-is. This lab does not add a constant-time audit of those libraries.
- After `commit_pqc` and before `activate_hybrid`, spends are still classical. That window is intentional and documented; operators who need hybrid immediately must activate in the same procedure.

If you take one idea from this series, take the ordering: measure the bytes, measure the time, migrate through a dual-signed hybrid state, and reject every spend that tries to keep the classical key alive after that state has moved on.

*The code is at [github.com/narditech/pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab).*
