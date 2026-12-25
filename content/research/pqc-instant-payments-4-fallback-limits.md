---
title: "Post-Quantum Instant Payments, part 4: fail-safe PQC fallback when QKD key pools exhaust (and honest limits)"
slug: pqc-instant-payments-4-fallback-limits
date: 2027-01-15
summary: "An exhausted QKD pool produced 24 hybrid seals and 226 automatic PQC fallbacks, with 250/250 payments settled. Telemetry, idempotency, and the lab's honest limits."
series: pqc-instant-payments-lab
part: 4
repo: https://github.com/narditech/pqc-instant-payments-lab
---

## Exhaustion is a planned scenario

A QKD pool that cannot keep up with a payment burst is not an edge case. Generation rate is a property of the link. Burst rate is a property of the rail. [pqc-instant-payments-lab](https://github.com/narditech/pqc-instant-payments-lab) therefore includes `hybrid-qkd-exhausted` in `cmd/bench/main.go`: `InitialKeys: 24`, `MaxKeyCount: 24`, `KeysPerSec: 0`, `Batch: 8`, and no warmup.

The recorded run (`go run ./cmd/bench -n 250 -warmup 15`, linux/amd64, Go 1.22.2) settled `250/250` payments. Telemetry: `24` hybrid seals, `226` automatic PQC fallbacks, `0` errors. Latency: p50 `584.6µs`, p99 `1.62ms`. Throughput: `1,500.2 tx/s`. No payment was dropped because the pool ran dry.

## Where fallback happens

`payments.Seal` in `internal/payments/processor.go` is the decision point. Hybrid mode calls `src.Take`. On success it seals `ModeHybrid` and increments `QKDHybridUsed`. On error it seals `ModePQC` instead:

```go
mat, err := src.Take(ctx)
if err != nil {
    env, sealErr := crypto.Seal(crypto.ModePQC, sender, recipient, plain, nil)
    if qkd.ClassifyFallback(err) {
        if tel != nil {
            tel.PQCFallbackExhausted.Add(1)
        }
        return env, PathFallbackExhausted, sealErr
    }
    if tel != nil {
        tel.PQCFallbackError.Add(1)
    }
    return env, PathFallbackError, sealErr
}
```

`qkd.ClassifyFallback` treats pool exhaustion as distinct from a transport or KMS error. Both paths still produce a pure-PQC envelope.

There is one more moment to cover. The debtor caches QKD keys, so if the KMS fails after an envelope is sealed, the creditor cannot fetch the key that opens it. The first version of the lab refused those payments. Now `Processor.Process` returns `qkd_key_unavailable`, nothing is settled, and `payments.Submit` seals the same instruction again in pure PQC under the same idempotency key. The payment continues under ML-KEM-768 and ML-DSA-65. It does not continue under classical-only cryptography.

`internal/qkd/telemetry.go` holds the counters: `QKDHybridUsed`, `PQCFallbackExhausted`, `PQCFallbackError`, and `PQCResealed`. `Snapshot` exports them as `qkd_hybrid_used`, `pqc_fallback_exhausted`, `pqc_fallback_error`, and `pqc_resealed`. The HTTP `/metrics` handler on `payments.Server` returns the same snapshot next to `settled`. Fallback that is invisible in metrics is a silent downgrade of the QKD path. The counters exist so operators can see it.

## Settlement still has to be exactly once

Cryptographic fallback does not relax payment correctness. `Processor.Process` opens the envelope, validates the instruction, and settles under a mutex. A repeated idempotency key with the same fingerprint returns the original settlement with `Replayed: true` and does not move the balance twice. The same key with a different payload is `idempotency_key_conflict`. A reused end-to-end ID with a new idempotency key is rejected. A payment first seen outside the five-minute replay window is rejected, but a late retry of one that already settled returns the settlement, so the client learns that the money moved. Amounts are `int64` minor units.

Those checks live in `internal/payments/processor.go` and `internal/payments/instruction.go`. They apply equally to classical, pure PQC, hybrid, and fallback envelopes. A retry after a timeout must not become a second debit, whether or not a QKD key was used.

## Honest limits

The lab is a reference implementation. Its gaps are part of the result.

- The KMS is a software simulator of ETSI GS QKD 014. It generates keys with `crypto/rand`. There is no optical fiber, no CV-QKD or DV-QKD hardware, and no trusted-node QKD network.
- Key generation rate, pool size, and KMS delay are configuration knobs, not measurements of a QKD link.
- SAE identity on the simulator is an `X-SAE-ID` header. A real KME authenticates the SAE, typically with mutual TLS, as ETSI GS QKD 014 requires HTTPS.
- There is no live Pix SPI, DICT, or TIPS connection, no ISO 20022 XML schema validation, and no bank ledger. Instructions are a compact JSON subset used to exercise sealing, replay, and settlement.
- Fallback leaves the hybrid suite altogether. A pure-PQC envelope also drops X25519 and Ed25519, so during a QKD outage the payment rests on ML-KEM-768 and ML-DSA-65 alone. A stricter design would keep the classical half and drop only the QKD key.
- Each participant has one balance, whatever the currency of the instruction.
- Amounts are `int64` minor units. The lab does not implement scheme limits, fraud checks, or pending/settled state machines.
- This envelope is not a replacement for an audited TLS 1.3 stack, and it is not a certified cryptographic module.
- CIRCL implements FIPS 203 and FIPS 204 in pure Go. That is useful for a portable lab; it is not a FIPS 140 validation.
- Fallback to pure PQC keeps payments moving when QKD keys are unavailable. It also means a burst can leave the QKD path; the telemetry counters are there so that shift is visible.
- Hybrid wire size is dominated by ML-KEM-768 ciphertext and the two signatures, base64-encoded in JSON. A production encoding would be binary.
- Benchmarks include localhost HTTP to the simulator. They exclude WAN latency, HSM signing, and durable storage.

If you take one operational idea from this series, take the pairing: hybrid when the pool can supply a key, pure PQC when it cannot, never a silent drop to classical-only, and counters that make the mix visible.

*The code is at [github.com/narditech/pqc-instant-payments-lab](https://github.com/narditech/pqc-instant-payments-lab).*
