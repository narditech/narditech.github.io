---
title: "Post-Quantum Instant Payments, part 3: benchmarking classical vs pure PQC vs hybrid QKD+PQC under burst traffic"
slug: pqc-instant-payments-3-benchmarks
date: 2027-01-14
summary: "Measured seal-open-settle latency, throughput, and wire size for classical, pure PQC, and hybrid QKD+PQC on linux/amd64 with Go 1.22.2."
series: pqc-instant-payments-lab
part: 3
repo: https://github.com/narditech/pqc-instant-payments-lab
---

## What was measured

[pqc-instant-payments-lab](https://github.com/narditech/pqc-instant-payments-lab) records a four-scenario comparison with `go run ./cmd/bench -n 250 -warmup 15`. `make bench` runs that command and then `go test -bench=. -benchmem -count=1 ./internal/crypto ./internal/payments`. The recorded environment is linux/amd64, Go 1.22.2. Latency is seal + open + settle on that machine, including local KMS HTTP for hybrid. Wire size is the JSON envelope from `Envelope.WireSize`.

These numbers describe that process on that machine. They are not a capacity claim for a payment scheme.

Healthy hybrid used a pool with `InitialKeys: 4096`, `MaxKeyCount: 8192`, `KeysPerSec: 1000`, and `Batch: 16`. Warmup is 15 payments plus 250 measured, which is why the healthy hybrid counter is 265 rather than 250.

## Burst comparison

| Scenario | p50 | p95 | p99 | tx/s | wire |
| --- | ---: | ---: | ---: | ---: | ---: |
| classical | 212.8µs | 225.3µs | 252.2µs | 4,613.3 | 605 B |
| pure PQC | 307.7µs | 778.1µs | 1.16ms | 2,591.0 | 6,311 B |
| hybrid QKD+PQC (healthy pool) | 692.2µs | 1.23ms | 1.63ms | 1,279.2 | 6,535–6,539 B |

Classical settled 250/250 with p50 `212.8µs`, p95 `225.3µs`, p99 `252.2µs`, and `4,613.3 tx/s`. The JSON envelope was `605 B`.

Pure PQC settled 250/250 with p50 `307.7µs`, p95 `778.1µs`, p99 `1.16ms`, and `2,591.0 tx/s`. The envelope was `6,311 B`, about 10.4× the classical wire size. The jump is ML-KEM-768 ciphertext plus the ML-DSA-65 signature, base64-encoded in JSON. A production encoding would be binary; the ratio would shrink, and it would still be large.

Hybrid QKD+PQC with a healthy pool settled 250/250 with p50 `692.2µs`, p95 `1.23ms`, p99 `1.63ms`, and `1,279.2 tx/s`. Wire size was `6,535–6,539 B`. Telemetry recorded `hybrid=265` and `exhausted=0`. The extra latency over pure PQC is the second KEM, the second signature, and the QKD fetch path.

## Go microbenchmarks

From the same `make bench` run:

| Benchmark | ns/op | B/op | allocs/op |
| --- | ---: | ---: | ---: |
| BenchmarkSealOpenClassical-4 | 218,307 | 6,576 | 79 |
| BenchmarkSealOpenPQC-4 | 390,473 | 23,864 | 85 |
| BenchmarkProcessHybrid-4 | 844,737 | — | — |

`BenchmarkSealOpenClassical-4` measured `218,307 ns/op` (`6,576 B/op`, `79 allocs/op`). `BenchmarkSealOpenPQC-4` measured `390,473 ns/op` (`23,864 B/op`, `85 allocs/op`). `BenchmarkProcessHybrid-4` measured `844,737 ns/op`. The process benchmarks include identity lookup, instruction validation, and settlement; the seal/open benchmarks isolate the envelope.

## How to read the table

Instant-payment schemes budget milliseconds, not microseconds, once network, ledger, and fraud checks are included. On this lab machine, even hybrid p99 stayed under 2ms for seal + open + settle against a local simulator. That does not mean a production rail can absorb a 10.4× wire increase without work. Message size hits queues, HSMs, log storage, and any hop that still assumes classical envelopes.

Throughput fell from `4,613.3 tx/s` classical to `2,591.0 tx/s` pure PQC to `1,279.2 tx/s` hybrid on a single sequential lab loop. Parallel settlement would change the absolute rates. The ordering would not: hybrid does more work per payment.

The healthy-pool hybrid run never exhausted (`exhausted=0`). Part 4 is the other case: 24 initial keys, zero regeneration, and automatic PQC fallback.

Next: part 4, fail-safe PQC fallback when QKD key pools exhaust, and honest limits.
