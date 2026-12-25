---
title: "Post-Quantum Instant Payments, part 2: integrating ETSI GS QKD 014 without breaking payment latency"
slug: pqc-instant-payments-2-etsi-qkd-014
date: 2027-01-13
summary: "A local ETSI GS QKD 014 KMS with a finite generation rate and a bounded pool, SAE-side batching, and HKDF-SHA256 that mixes QKD bytes with ML-KEM-768 and X25519."
series: pqc-instant-payments-lab
part: 2
repo: https://github.com/narditech/pqc-instant-payments-lab
---

## QKD is a key-delivery API, not a payment protocol

Quantum key distribution, when it is available, produces shared secret bits between two endpoints. Instant-payment software does not speak optics. It speaks a key-management API. ETSI GS QKD 014 is that API: a KME delivers keys to a master SAE and a slave SAE over HTTPS, identified by SAE IDs.

[pqc-instant-payments-lab](https://github.com/narditech/pqc-instant-payments-lab) implements the client and a local simulator of that API. The simulator is software. It mints keys with `crypto/rand`. It is not a QKD device.

## The three endpoints

`internal/qkd/etsi014.go` is the client. `NewClient` builds a client with a bounded timeout; a timeout of zero uses 250ms. The three calls match the ETSI paths:

- `Client.Status` — `GET /api/v1/keys/{slave_SAE_ID}/status`
- `Client.EncKeys` — `POST /api/v1/keys/{slave_SAE_ID}/enc_keys`
- `Client.DecKeys` — `POST /api/v1/keys/{master_SAE_ID}/dec_keys`

The master SAE identity travels as an `X-SAE-ID` header. A real KME authenticates the SAE, typically with mutual TLS. The lab simulator accepts the header as-is so the key-delivery path can be exercised without a PKI.

`Status` reports `stored_key_count`, `max_key_count`, `key_size`, and `max_key_per_request`. `EncKeys` asks for `number` keys of `size` bits and returns a key container of `key_ID` plus base64 key bytes. `DecKeys` retrieves previously issued keys by ID so the creditor can open a hybrid envelope without the key bytes having travelled on the payment wire. A delivered key is removed from the KME, as clause 5.4 of the specification says, so each key can be fetched once. That is why the creditor asks for it only after the envelope's signatures verify, and recognizes a retried envelope by its digest.

## Finite rate, bounded pool, SAE-side cache

`internal/qkd/simulator.go` models the constraints that make QKD awkward for burst traffic. `SimulatorConfig` carries `InitialKeys`, `MaxKeyCount`, `KeysPerSec`, `MaxPerRequest`, and `ResponseDelay`. Defaults include a 256-bit key size, a pool cap of 1024, and at most 128 keys per request. `generateLoop` mints keys at `KeysPerSec` until the pool hits `MaxKeyCount`. If `KeysPerSec` is zero, generation never starts. `handleEncKeys` returns HTTP 503 with `insufficient keys in pool` when the request asks for more keys than are stored.

A payment sealer that called the KMS once per instruction would put KMS HTTP on the critical path of every payment, and would stall when the pool ran dry. `internal/qkd/source.go` is the SAE-side cache. `NewSource` defaults `Batch` to 8. `Source.Take` returns one unused key and refills when the local cache is empty. If a batched `EncKeys` fails because the pool is nearly empty, the source retries with a request for a single key. `Source.Fetch` retrieves a previously issued key by ID for the opening side.

That batching is the latency control: most payments consume a cached key and skip a KMS round trip. The cache is finite. When it cannot refill, `Take` returns `ErrExhausted`. When the KMS fails or times out, `Take` returns that error for one second without calling again, so a burst does not wait for one timeout after another.

## Combining QKD with ML-KEM-768 and X25519

QKD key bytes are additional input keying material. They do not replace the KEMs. `internal/crypto/hybrid.go` builds the hybrid AES key as follows: ephemeral X25519 against the recipient, ML-KEM-768 encapsulation to the recipient, then HKDF-SHA256 over the concatenation of the two shared secrets and the QKD key. The QKD `key_ID` is written into the envelope; the key bytes are not.

```go
ikm := concat(xSS, mSS, qkd.Key)
salt := concat(env.X25519Eph, ct, []byte(qkd.KeyID), recipient.X25519.Bytes(), recipient.MLKEMRaw, []byte(sender.ID), []byte(recipient.ID))
return deriveAESKey(ikm, salt, hkdfInfoHybrid)
```

`deriveAESKey` in `internal/crypto/aead.go` is HKDF-SHA256. The hybrid info string is `pqc-instant-payments-lab/v1/hybrid`. `crypto.Seal` and `crypto.Open` then AES-256-GCM the instruction. Hybrid mode still dual-signs with Ed25519 and ML-DSA-65.

`payments.Seal` in `internal/payments/processor.go` is the policy layer. Hybrid mode tries `src.Take` first. On success it calls `crypto.Seal` with `ModeHybrid` and increments `qkd_hybrid_used`. On exhaustion or KMS error it seals with `ModePQC` instead of dropping the payment. Part 4 covers that fallback.

## Latency is a pool problem

The cryptographic work of ML-KEM-768 is measurable and, as part 3 shows, still well under a millisecond on the lab machine for a seal/open pair. The QKD path adds localhost HTTP to the simulator, cache misses, and the possibility of an empty pool. A production QKD link would add WAN or metro delay and a generation rate far below a payment burst. The lab's `KeysPerSec`, `MaxKeyCount`, and `ResponseDelay` knobs exist so those constraints can be turned up until the fallback path fires.

The useful property is not that every payment uses a QKD key. It is that a payment still settles when the pool cannot supply one, and that telemetry records which path was used.

Next: part 3, benchmarking classical vs pure PQC vs hybrid QKD+PQC under burst traffic.
