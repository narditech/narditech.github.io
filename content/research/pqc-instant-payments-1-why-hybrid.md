---
title: "Post-Quantum Instant Payments, part 1: why instant payments need hybrid post-quantum security before Q-Day"
slug: pqc-instant-payments-1-why-hybrid
date: 2027-01-12
summary: "Harvest-now-decrypt-later applies to Pix- and TIPS-style payment instructions and settlement logs. Hybrid ML-KEM-768, ML-DSA-65, X25519 and Ed25519 is the migration path this lab measures."
series: pqc-instant-payments-lab
part: 1
repo: https://github.com/narditech/pqc-instant-payments-lab
---

## The records that outlive the cryptography

Instant-payment schemes move value in seconds. The cryptographic objects around that movement last much longer. A Pix- or TIPS-style instruction carries an end-to-end identifier, an amount, debtor and creditor keys, and a timestamp. Settlement logs keep those fields, plus the sealed envelope that protected them in transit. An adversary who records ciphertext today does not need a cryptographically relevant quantum computer today. They need one later, while the payment record is still sensitive.

That is harvest-now-decrypt-later. For a card authorization with a short dispute window the exposure is bounded. For an instant-payment instruction that names counterparties, amounts, and account keys, and for the settlement log that retains it, the exposure is the retention period of the rail. Waiting for Q-Day to start a migration leaves years of already-captured traffic unprotected.

Classical X25519 and Ed25519 are the right tools for the threat model they were designed for. They are not a post-quantum plan. NIST FIPS 203 (ML-KEM) and FIPS 204 (ML-DSA) are the standardized replacements. A cut-over that drops the classical algorithms on a flag day is a different risk: implementation bugs, unknown interoperability, and a single point of cryptographic failure. Hybrid keeps both.

## What the lab actually seals

[pqc-instant-payments-lab](https://github.com/narditech/pqc-instant-payments-lab) is a local Go reference for that hybrid path. Payment instructions, SAE identifiers, and balances are synthetic. Nothing is connected to Pix SPI, TIPS, a bank, or a QKD vendor.

Each participant is a `crypto.Identity` from `internal/crypto/keys.go`, created by `GenerateIdentity`. The identity holds classical keys (X25519, Ed25519) and PQC keys (ML-KEM-768, ML-DSA-65). The PQC implementations come from `github.com/cloudflare/circl` (`go.mod` pins `v1.6.3`). There is no CGo and no liboqs.

Three suites are named in `internal/crypto/mode.go`:

```go
// ModeClassical is X25519 + Ed25519 + AES-256-GCM.
ModeClassical Mode = "classical"
// ModePQC is ML-KEM-768 + ML-DSA-65 + AES-256-GCM.
ModePQC Mode = "pqc"
// ModeHybrid is X25519 + ML-KEM-768 + optional QKD key material,
// dual Ed25519 and ML-DSA-65 signatures, and AES-256-GCM.
ModeHybrid Mode = "hybrid"
```

`internal/crypto/classical.go` derives the AES key from an ephemeral X25519 exchange. `internal/crypto/pqc.go` encapsulates to the recipient's ML-KEM-768 public key. `internal/crypto/hybrid.go` does both, concatenates the QKD key bytes, then feeds `X25519_ss || ML-KEM_ss || QKD_key` into HKDF-SHA256. Hybrid envelopes are dual-signed: Ed25519 and ML-DSA-65 over the same AAD, nonce, and ciphertext. Both signatures must verify in `Open`. The sender chooses the suite, so the recipient sets the floor: the settlement processor refuses classical envelopes by default. Otherwise one forged Ed25519 signature would be enough to spend.

The public entry points are `crypto.Seal` and `crypto.Open` in `internal/crypto/envelope.go`. AES-256-GCM is the bulk cipher in every mode. The suite choice changes how the AES key is established and which signatures authenticate the envelope.

## Why hybrid, and why now

A payment rail cannot treat confidentiality and authenticity as separate migration projects. If the KEM is post-quantum and the signature is still only Ed25519, a future adversary who forges the classical signature can still inject or rewrite instructions. If the signature is ML-DSA-65 and the KEM is still only X25519, harvested ciphertexts remain decryptable later. Hybrid addresses both halves.

The cost is real. Pure PQC and hybrid envelopes are much larger on the wire than classical ones, and they take longer to seal and open. Part 3 of this series reports the measured numbers. The engineering question is whether those costs fit an instant-payment budget, and what happens when an optional QKD key pool cannot keep up. Parts 2 and 4 cover the ETSI GS QKD 014 path and the fail-safe fallback.

The design stance of the lab is written in its README: each payment is sealed under a fresh KEM, authenticated with the suite's signature, settled exactly once by idempotency key and end-to-end ID, and if the QKD key pool is empty or the KMS is slow or unreachable the payment goes out in pure PQC instead of being dropped. That fallback gives up the classical half as well, a limit part 4 comes back to.

## What is in the series

Part 2 covers `internal/qkd/etsi014.go`, the local simulator, and SAE-side caching, and how QKD key material is combined with ML-KEM-768 and X25519. Part 3 reports classical vs pure PQC vs hybrid QKD+PQC under burst traffic. Part 4 walks through pool exhaustion, telemetry, idempotency, and the lab's honest limits.

Next: part 2, integrating ETSI GS QKD 014 without breaking payment latency.
