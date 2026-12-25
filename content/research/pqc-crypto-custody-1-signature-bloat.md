---
title: "Post-Quantum Crypto Custody, part 1: the signature bloat problem in post-quantum crypto wallets"
slug: pqc-crypto-custody-1-signature-bloat
date: 2027-01-19
summary: "Measured public-key, signature, and transaction sizes for Ed25519, ECDSA-P256, ML-DSA-65, SLH-DSA-SHA2-128f, and hybrid dual-signing, plus simulated 1 MB block capacity."
series: pqc-crypto-custody-lab
part: 1
repo: https://github.com/narditech/pqc-crypto-custody-lab
---

## Classical wallets are small because the signatures are small

An Ed25519 public key is 32 bytes. An Ed25519 signature is 64 bytes. ECDSA P-256 is the same order of magnitude. Wallet formats, hardware displays, QR encodings, and block-capacity debates all assume those sizes. NIST FIPS 204 (ML-DSA) and FIPS 205 (SLH-DSA) do not. A custody stack that swaps the algorithm and keeps the old size budget will discover the problem on the wire, not in the whitepaper.

[pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab) measures that jump in pure Go. The Makefile sets `CGO_ENABLED=0`. PQC implementations come from `github.com/cloudflare/circl` `v1.6.5`. There is no liboqs. The recorded `make bench` environment is Go 1.25.0, linux/amd64.

## Five schemes, one interface

`internal/schemes/schemes.go` defines `Scheme`: generate, marshalled sizes, timed sign and verify. The five implementations are:

- `internal/schemes/ed25519.go` — Ed25519, 32-byte public key, 64-byte signature
- `internal/schemes/p256.go` — ECDSA P-256, 65-byte uncompressed public key, 64-byte raw `r||s` signature
- `internal/schemes/mldsa65.go` — NIST FIPS 204 ML-DSA-65
- `internal/schemes/slhdsa.go` — NIST FIPS 205 SLH-DSA-SHA2-128f
- `internal/schemes/hybrid.go` — Ed25519 concatenated with ML-DSA-65

P-256 signatures are raw `r||s` rather than ASN.1 DER so the size is stable. SLH-DSA uses SHA2-128f, the FIPS 205 category-1 fast parameter set. SHA2-128s has smaller signatures (7856 B) but signing is far slower. The lab measures SHA2-128f and documents the trade-off. Both keep a 32-byte public key.

Hybrid layout in `hybrid.go`:

```text
public key  = Ed25519 pk (32) || ML-DSA-65 pk (1952)
signature   = Ed25519 sig (64) || ML-DSA-65 sig (3309)
```

Both signatures must verify. A missing, truncated, or invalid half fails closed.

## Measured sizes and 1 MB simulated block capacity

`tx` is a length-prefixed demo spend from `Tx.WireBytes` carrying public keys and signatures. It is not a Bitcoin or Ethereum encoding. `tx/MB = floor(1_000_000 / tx)`. Block headers and other overhead are ignored.

| Scheme | pk | sig | tx | tx / 1 MB |
| --- | ---: | ---: | ---: | ---: |
| Ed25519 | 32 B | 64 B | 174 B | 5,747 |
| ECDSA-P256 | 65 B | 64 B | 207 B | 4,830 |
| ML-DSA-65 | 1,952 B | 3,309 B | 5,339 B | 187 |
| SLH-DSA-SHA2-128f | 32 B | 17,088 B | 17,198 B | 58 |
| Hybrid-Ed25519-ML-DSA-65 | 1,984 B | 3,373 B | 5,435 B | 183 |

These sizes were reproduced with `make bench` on Go 1.25.0, linux/amd64, `CGO_ENABLED=0`. They are marshalled bytes from the process, not copied from a spec sheet.

A hybrid spend is about 31× larger than the Ed25519 spend in this encoding (`5435 / 174`). An SLH-DSA-SHA2-128f spend is about 99× larger (`17198 / 174`). Simulated capacity falls from `5,747 tx/MB` to `183 tx/MB` hybrid and `58 tx/MB` for SLH-DSA-SHA2-128f.

The two PQC schemes are not at the same security level: ML-DSA-65 is NIST category 3 and SLH-DSA-SHA2-128f is category 1. ML-DSA-65 is the practical hybrid partner because 3,309-byte signatures are large and still usable. SLH-DSA-SHA2-128f keeps a 32-byte public key and hash-based security, at 17,088-byte signatures. That trade-off is why part 2 treats ML-DSA-65 as the high-throughput custody workhorse and SLH-DSA as a candidate for cold-storage root keys.

## What bloat does not change

Larger signatures do not relax verification. A custody engine that accepts a classical-only spend after a hybrid migration has not migrated. Parts 3 and 4 cover the `CLASSICAL_ONLY` → `HYBRID_MIGRATING` → `PQC_ONLY` state machine and the fail-closed tests. Size is the first constraint. Downgrade resistance is the second.

The lab is inspired by current BIP-360, EIP-7932, and NIST PQC migration debates. It is not an implementation of those proposals. BIP-360 drafts an output type without the quantum-exposed key path and leaves post-quantum signatures to later proposals, and EIP-7932 drafts a registry of signature algorithms. Balances are demo integers. Nothing here talks to Bitcoin, Ethereum, an HSM, or a hardware wallet.

Next: part 2, signing and verification throughput.
