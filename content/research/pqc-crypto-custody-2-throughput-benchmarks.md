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

Part 1 measured bytes. Custody also has a time budget: a withdrawal desk signs, a watcher verifies, a block or batch verifier checks many signatures in a loop. [pqc-crypto-custody-lab](https://github.com/narditech/pqc-crypto-custody-lab) records those costs in `internal/bench/measure.go`, driven by `cmd/bench/main.go`. Sign and verify timings start from marshalled key bytes and include unmarshal. The recorded `make bench` environment is Go 1.25.0, linux/amd64, `CGO_ENABLED=0`, 1,000 samples, with SLH-DSA capped at 40 samples because signing is slower. Every sample signs a different message.

These timings are from one Linux/amd64 environment. They are not a production SLA.

## Sign latency

| Scheme | sign p50 | sign p99 |
| --- | ---: | ---: |
| Ed25519 | 15.7µs | 32.1µs |
| ECDSA-P256 | 49.0µs | 100.6µs |
| ML-DSA-65 | 213.9µs | 885.9µs |
| SLH-DSA-SHA2-128f | 12.70ms | 13.30ms |
| Hybrid-Ed25519-ML-DSA-65 | 234.2µs | 993.5µs |

Ed25519 sign p50 is `15.7µs` / p99 `32.1µs`. ECDSA-P256 is `49.0µs` / `100.6µs`. ML-DSA-65 is `213.9µs` / `885.9µs`: slower than classical, and about a millisecond at p99 on this machine. Hybrid is `234.2µs` / `993.5µs`, roughly the sum of the two halves, which is what dual-signing should cost.

The gap between p50 and p99 is part of the algorithm. ML-DSA signs by rejection sampling: it tries until a signature passes, about five attempts on average for ML-DSA-65. The first version of this benchmark signed one message over and over. Signing in the lab is deterministic, so every sample repeated the same number of attempts, and the result described one key and message instead of the scheme. [Pull request 3](https://github.com/narditech/pqc-crypto-custody-lab/pull/3) signs a new message per sample, and the numbers here come from that version.

SLH-DSA-SHA2-128f sign p50 is `12.70ms` / p99 `13.30ms`. That is about 60 times the ML-DSA-65 median, at a lower security category (1 against 3). A hot wallet that signs every user withdrawal with SLH-DSA-SHA2-128f will feel it. A cold-storage root that signs rarely may not.

## Verify latency and batch throughput

| Scheme | verify p50 | verify p99 | batch/s |
| --- | ---: | ---: | ---: |
| Ed25519 | 37.1µs | 56.2µs | 26,914 |
| ECDSA-P256 | 64.8µs | 120.2µs | 16,328 |
| ML-DSA-65 | 81.1µs | 208.8µs | 11,766 |
| SLH-DSA-SHA2-128f | 776.7µs | 859.7µs | 1,219 |
| Hybrid-Ed25519-ML-DSA-65 | 121.9µs | 199.8µs | 7,716 |

Verification is the cheaper half for ML-DSA-65: p50 `81.1µs` / p99 `208.8µs`, `11,766 batch/s`. Hybrid verify is `121.9µs` / `199.8µs`, `7,716 batch/s`. Hybrid verification costs about the sum of the two halves. Both must pass.

SLH-DSA-SHA2-128f verify p50 is `776.7µs` / p99 `859.7µs`, `1,219 batch/s`. Verification is much cheaper than signing, and still far below ML-DSA-65 batch throughput.

## Why ML-DSA-65 is the workhorse

High-throughput custody signs and verifies continuously: deposit attribution, withdrawal authorization, policy co-sign, watcher checks. ML-DSA-65 fits that loop. Sign p99 stayed under a millisecond in the recorded run. Verify batch throughput stayed in the same order of magnitude as the classical baselines. The remaining problem is bytes, which part 1 measured: `5,339 B` transactions and `187 tx/MB`.

SLH-DSA-SHA2-128f is a different instrument. The public key is 32 bytes, the same size as Ed25519, and the security assumption is hash-based rather than lattice-based. The signature is `17,088 B` and signing is `12.70ms` at p50. That profile fits a cold-storage root key or a rarely rotated custody root, where signature frequency is low and algorithm diversity is the point. It is a poor default for every hot-wallet spend.

Hybrid Ed25519 + ML-DSA-65 is the migration state, not the end state. It pays both signatures so a classical break and a PQC break are not equivalent during the window. Part 3 covers how the lab enters and leaves that state without accepting a classical-only spend.

The custody engine itself uses Ed25519 as the classical key. ECDSA-P256 is measured as a second classical baseline.

Next: part 3, dual-signed hybrid custody and commit-and-migrate state machines.
