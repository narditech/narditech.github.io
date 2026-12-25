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

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .accent{fill:none;stroke:var(--copper);stroke-width:1.6}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 430" role="img" aria-label="Retry sequence: timeout ambiguity resolved by idempotency key and DUPLICATE response"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<text class="t" x="110" y="30">Client</text><text class="t" x="380" y="30">Edge + Redis</text><text class="t" x="640" y="30">Ledger + DynamoDB</text>
<path class="dash" d="M110 45 V400"/><path class="dash" d="M380 45 V400"/><path class="dash" d="M640 45 V400"/>
<path class="arr" d="M110 80 H375"/><text class="s" x="242" y="70">POST /payments · Idempotency-Key: K</text>
<path class="arr" d="M380 120 H635"/><text class="s" x="507" y="110">Transfer(transfer_id = K)</text>
<rect class="accent" x="520" y="138" width="240" height="44" rx="8"/><text class="s" x="640" y="157">transaction commits</text><text class="s" x="640" y="174">money moved ✓</text>
<path class="dash" d="M640 210 H385"/><text class="lbl" x="512" y="200">response lost — timeout</text>
<text class="s" x="242" y="245">did it move? nobody knows…</text>
<path class="arr" d="M110 285 H375"/><text class="s" x="242" y="275">retry, same key K</text>
<path class="arr" d="M380 325 H635"/><text class="s" x="507" y="315">Transfer(transfer_id = K) again</text>
<path class="arr" d="M640 365 H115"/><text class="lbl" x="380" y="355">DUPLICATE — no second debit</text>
<text class="s" x="380" y="408">The retry is safe because the operation is idempotent end to end.</text>
</svg><figcaption>Timeout ambiguity, resolved: the retry carries the same key, and the ledger answers DUPLICATE instead of debiting twice.</figcaption></figure>


## Layer one: the edge claims the key

Every `POST /payments` must carry an `Idempotency-Key` header. The FastAPI edge claims it in Redis with `SET NX`, writing a "processing" marker with a 30-second TTL. That single atomic operation sorts incoming requests into three buckets:

- **Key is new.** This request owns the payment and proceeds to the ledger.
- **Key exists and is still processing.** A concurrent duplicate — the classic double-click. It gets `409` immediately instead of racing the original.
- **Key exists with a finished response.** A retry after the fact. The cached response is replayed for 24 hours, marked with `Idempotent-Replayed: true`.

There is a fourth case, and it matters: the same key arriving with a *different body*. That is not a retry; it is a client bug or an attack. A SHA-256 fingerprint of the request body detects it, and the edge rejects it with `422` instead of silently replaying an answer to a question nobody asked.

**Update, December 25, 2026:** the fingerprint was taken from the body as the service had parsed it, and that breaks during a rolling deploy. If the new version knows one optional field more, the same request gets two different fingerprints, and a legitimate retry that lands on the other version is answered `422`. The ledger still kept the money from moving twice. Since [pull request #4](https://github.com/narditech/payments-grpc-lab/pull/4), the edge also keeps a fingerprint of the JSON as the client sent it, and a retry has to match one of the two.

This layer is fast and friendly. It absorbs retries cheaply, gives concurrent duplicates a clean answer, and keeps load off the ledger. It is also, by itself, not enough — because Redis is a cache. It can be flushed, evicted, or lost in a failover. If the only record of "this payment already happened" lives in a cache, then losing the cache means the next retry executes the payment again.

## Layer two: the ledger refuses a second write

So the key does not stop at the edge. It travels through the gRPC call as the `transfer_id`, and the ledger writes the transfer record inside the same DynamoDB transaction that debits and credits — conditional on that `transfer_id` not existing yet (`attribute_not_exists`).

That makes the ledger independently idempotent. Even if Redis is wiped completely, a retry reaches the ledger, fails the condition, and returns `DUPLICATE`. Money does not move twice. One of the tests does exactly this: flush the cache, retry, assert the balances are unchanged.

## Why both layers earn their place

It is tempting to ask why not keep only the ledger layer, since it is the real guarantee. Because the edge layer buys things the ledger cannot: instant replays without a database round trip, a clean `409` for in-flight duplicates instead of a transaction conflict, and protection against retry storms hammering the core. Conversely, keeping only the edge layer would make correctness depend on a cache — an unacceptable trade when the payload is money.

The principle generalizes beyond this lab: **caches optimize, systems of record guarantee.** Put the fast, friendly behavior where it is cheap, but anchor the invariant — money moves once — in the same atomic write that moves the money. Then every layer above it can fail, restart, or be flushed, and the guarantee survives.

*Next: why the edge speaks REST and the ledger speaks gRPC.*
