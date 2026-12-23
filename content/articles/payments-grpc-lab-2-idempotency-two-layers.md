---
title: "payments-grpc-lab, part 2: idempotency in two layers: Redis optimizes, the ledger guarantees"
slug: payments-grpc-lab-2-idempotency-two-layers
date: 2026-12-23
summary: "Fast replays at the edge, hard guarantees in the ledger. Why losing the cache must never cause a double debit."
series: payments-grpc-lab
part: 2
repo: https://github.com/narditech/payments-grpc-lab
---

# Idempotency in two layers: Redis optimizes, the ledger guarantees

Ask where idempotency should live in a payments system and you will hear two answers: at the API edge, in a cache; or deep in the core, next to the money. In [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) I implemented both — deliberately, because they solve different problems.

## Layer one: the edge claims the key

Every `POST /payments` must carry an `Idempotency-Key` header. The FastAPI edge claims it in Redis with `SET NX`, writing a "processing" marker with a 30-second TTL. That single atomic operation sorts incoming requests into three buckets:

- **Key is new.** This request owns the payment and proceeds to the ledger.
- **Key exists and is still processing.** A concurrent duplicate — the classic double-click. It gets `409` immediately instead of racing the original.
- **Key exists with a finished response.** A retry after the fact. The cached response is replayed for 24 hours, marked with `Idempotent-Replayed: true`.

There is a fourth case, and it matters: the same key arriving with a *different body*. That is not a retry; it is a client bug or an attack. A SHA-256 fingerprint of the request body detects it, and the edge rejects it with `422` instead of silently replaying an answer to a question nobody asked.

This layer is fast and friendly. It absorbs retries cheaply, gives concurrent duplicates a clean answer, and keeps load off the ledger. It is also, by itself, not enough — because Redis is a cache. It can be flushed, evicted, or lost in a failover. If the only record of "this payment already happened" lives in a cache, then losing the cache means the next retry executes the payment again.

## Layer two: the ledger refuses a second write

So the key does not stop at the edge. It travels through the gRPC call as the `transfer_id`, and the ledger writes the transfer record inside the same DynamoDB transaction that debits and credits — conditional on that `transfer_id` not existing yet (`attribute_not_exists`).

That makes the ledger independently idempotent. Even if Redis is wiped completely, a retry reaches the ledger, fails the condition, and returns `DUPLICATE`. Money does not move twice. One of the tests does exactly this: flush the cache, retry, assert the balances are unchanged.

## Why both layers earn their place

It is tempting to ask why not keep only the ledger layer, since it is the real guarantee. Because the edge layer buys things the ledger cannot: instant replays without a database round trip, a clean `409` for in-flight duplicates instead of a transaction conflict, and protection against retry storms hammering the core. Conversely, keeping only the edge layer would make correctness depend on a cache — an unacceptable trade when the payload is money.

The principle generalizes beyond this lab: **caches optimize, systems of record guarantee.** Put the fast, friendly behavior where it is cheap, but anchor the invariant — money moves once — in the same atomic write that moves the money. Then every layer above it can fail, restart, or be flushed, and the guarantee survives.

*Next: why the edge speaks REST and the ledger speaks gRPC.*
