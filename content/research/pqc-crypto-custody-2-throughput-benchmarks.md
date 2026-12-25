---
title: "Post-Quantum Crypto Custody, part 2: signing and verification throughput: ML-DSA-65 vs SLH-DSA vs hybrid"
slug: pqc-crypto-custody-2-throughput-benchmarks
date: 2027-01-20
summary: "Measured sign and verify latency, and batch verification rates, for Ed25519, ECDSA-P256, ML-DSA-65, SLH-DSA-SHA2-128f, and hybrid dual-signing."
series: pqc-crypto-custody-lab
part: 2
repo: https://github.com/narditech/pqc-crypto-custody-lab
---

## Size is not the only budget

Part 1 measured bytes. Custody also has a time budget: a withdrawal desk signs, a watcher verifies, a block or batch verifier checks many signatures in a loop. [pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab) records those costs in `internal/bench/measure.go`, driven by `cmd/bench/main.go`. Sign and verify timings start from marshalled key bytes and include unmarshal. The recorded `make bench` environment is Go 1.25.0, linux/amd64, `CGO_ENABLED=0`, 200 samples, with SLH-DSA capped at 40 samples because signing is slower.

These timings are from one Linux/amd64 environment. They are not a production SLA.

## Sign latency

| Scheme | sign p50 | sign p99 |
| --- | ---: | ---: |
| Ed25519 | 20.4µs | 32.2µs |
| ECDSA-P256 | 52.1µs | 66.2µs |
| ML-DSA-65 | 359.6µs | 595.0µs |
| SLH-DSA-SHA2-128f | 15.56ms | 15.67ms |
| Hybrid-Ed25519-ML-DSA-65 | 667.4µs | 928.0µs |

Ed25519 sign p50 is `20.4µs` / p99 `32.2µs`. ECDSA-P256 is `52.1µs` / `66.2µs`. ML-DSA-65 is `359.6µs` / `595.0µs`: slower than classical, still sub-millisecond at p99 on this machine. Hybrid is `667.4µs` / `928.0µs`, roughly the sum of the two halves, which is what dual-signing should cost.

SLH-DSA-SHA2-128f sign p50 is `15.56ms` / p99 `15.67ms`. That is two orders of magnitude above ML-DSA-65. A hot wallet that signs every user withdrawal with SLH-DSA-SHA2-128f will feel it. A cold-storage root that signs rarely may not.

## Verify latency and batch throughput

| Scheme | verify p50 | verify p99 | batch/s |
| --- | ---: | ---: | ---: |
| Ed25519 | 46.6µs | 66.7µs | 21,041 |
| ECDSA-P256 | 75.3µs | 90.9µs | 12,966 |
| ML-DSA-65 | 99.0µs | 197.4µs | 9,960 |
| SLH-DSA-SHA2-128f | 893.3µs | 905.9µs | 1,120 |
| Hybrid-Ed25519-ML-DSA-65 | 144.7µs | 196.3µs | 6,892 |

Verification is the cheaper half for ML-DSA-65: p50 `99.0µs` / p99 `197.4µs`, `9,960 batch/s`. Hybrid verify is `144.7µs` / `196.3µs`, `6,892 batch/s`. Hybrid verification costs about the sum of the two halves. Both must pass.

SLH-DSA-SHA2-128f verify p50 is `893.3µs` / p99 `905.9µs`, `1,120 batch/s`. Verification is much cheaper than signing, and still far below ML-DSA-65 batch throughput.

## Why ML-DSA-65 is the workhorse

High-throughput custody signs and verifies continuously: deposit attribution, withdrawal authorization, policy co-sign, watcher checks. ML-DSA-65 fits that loop. Sign p99 stayed under a millisecond in the recorded run. Verify batch throughput stayed in the same order of magnitude as the classical baselines. The remaining problem is bytes, which part 1 measured: `5,339 B` transactions and `187 tx/MB`.

SLH-DSA-SHA2-128f is a different instrument. The public key is 32 bytes, the same size as Ed25519, and the security assumption is hash-based rather than lattice-based. The signature is `17,088 B` and signing is `15.56ms` at p50. That profile fits a cold-storage root key or a rarely rotated custody root, where signature frequency is low and algorithm diversity is the point. It is a poor default for every hot-wallet spend.

Hybrid Ed25519 + ML-DSA-65 is the migration state, not the end state. It pays both signatures so a classical break and a PQC break are not equivalent during the window. Part 3 covers how the lab enters and leaves that state without accepting a classical-only spend.

The custody engine itself uses Ed25519 as the classical key. ECDSA-P256 is measured as a second classical baseline.

Next: part 3, dual-signed hybrid custody and commit-and-migrate state machines.
