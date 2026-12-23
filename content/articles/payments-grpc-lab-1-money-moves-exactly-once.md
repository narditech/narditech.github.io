---
title: "payments-grpc-lab, part 1: money moves exactly once: the timeout is the hard part"
slug: payments-grpc-lab-1-money-moves-exactly-once
date: 2026-12-23
summary: "A payment API is easy until the network times out. Why exactly-once money movement is a design problem, not a retry setting."
series: payments-grpc-lab
part: 1
repo: https://github.com/narditech/payments-grpc-lab
---

# Money moves exactly once: the timeout is the hard part

Every payments engineer eventually meets the same uncomfortable question: the client sent a payment, the network timed out, and nobody knows whether the money moved.

That ambiguity — not the happy path — is what I built [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) to explore. It is a small, production-shaped reference implementation: a FastAPI edge service calls a gRPC ledger that records double-entry transfers atomically in DynamoDB, with Redis handling idempotency keys at the edge. The design goal fits in one sentence: **money moves exactly once, even when clients retry, requests race, the cache disappears, or the network times out.**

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
</style><svg viewBox="0 0 760 300" role="img" aria-label="Architecture: client to FastAPI edge, Redis idempotency, gRPC ledger, DynamoDB"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="105" width="120" height="80" rx="10"/><text class="t" x="70" y="140">Client</text><text class="s" x="70" y="162">browser / app</text>
<rect class="box" x="205" y="105" width="150" height="80" rx="10"/><text class="t" x="280" y="135">payments</text><text class="s" x="280" y="155">FastAPI edge</text><text class="s" x="280" y="172">REST / JSON</text>
<rect class="box" x="205" y="15" width="150" height="62" rx="10"/><text class="t" x="280" y="42">Redis</text><text class="s" x="280" y="62">idempotency keys</text>
<rect class="box" x="430" y="105" width="150" height="80" rx="10"/><text class="t" x="505" y="135">ledger</text><text class="s" x="505" y="155">grpc.aio service</text><text class="s" x="505" y="172">ledger.v1 contract</text>
<rect class="box" x="620" y="105" width="130" height="80" rx="10"/><text class="t" x="685" y="140">DynamoDB</text><text class="s" x="685" y="162">atomic transfers</text>
<path class="arr" d="M130 145 H200"/><text class="lbl" x="165" y="132">HTTPS</text>
<path class="arr" d="M355 145 H425"/><text class="lbl" x="390" y="125">gRPC</text><text class="s" x="390" y="168">HTTP/2</text>
<path class="arr" d="M580 145 H615"/>
<path class="dash" d="M280 105 V82"/><text class="s" x="330" y="95">SET NX claim</text>
<text class="s" x="380" y="225">REST where the outside world connects · gRPC where services talk</text>
<text class="s" x="380" y="248">Redis optimizes the edge — the ledger guarantees exactly once</text>
</svg><figcaption>The payments-grpc-lab architecture: REST at the edge, gRPC in the core, idempotency in two layers.</figcaption></figure>


## Why a timeout is worse than an error

An error is information. If the server says "insufficient funds", the client knows the payment did not happen and can show that to the user. A timeout is the absence of information. The request may never have arrived. It may have arrived and failed. Or — the dangerous case — it may have arrived, committed, and only the response was lost.

Faced with that ambiguity, the client has two bad options. Retry, and risk paying twice. Don't retry, and risk telling the user a payment failed when it actually succeeded. Neither is acceptable when the payload is money.

The way out is to make the retry safe by construction. If the operation is idempotent end to end — if repeating it produces the same result as doing it once — then the client can retry aggressively and the worst case is a harmless answer: "already done."

## What "exactly once" really means

Exactly-once delivery over a network is impossible in the strict sense; messages can always be lost. What payment systems actually build is *effectively* once: at-least-once delivery combined with idempotent processing, so the effect on balances happens a single time no matter how many times the request arrives.

That requires three ingredients working together. First, every payment intention carries a unique identity — an idempotency key generated by the client when the intention is created, not on each retry. Second, the system records that identity atomically with the money movement itself, so there is no window where money moved but the record didn't. Third, a repeated request is answered from that record instead of being executed again.

In the lab, the key travels from the HTTP header `Idempotency-Key` all the way into the ledger as the `transfer_id`, and the DynamoDB transaction that debits and credits also writes the transfer record, conditional on that id not existing yet. If the first attempt committed and the response was lost, the retry hits that condition and the ledger answers `DUPLICATE` instead of debiting again. The client reconciles from that answer.

## The scenarios that matter

The test suite is organized around failure, not success: the same request retried, the same key with a different body, two identical requests racing, insufficient funds, a wiped Redis cache, a ledger that is briefly unavailable, a ledger slower than the deadline. Thirteen end-to-end tests walk through HTTP, a real in-process gRPC server, DynamoDB and Redis, asserting in each case that money moved once — or not at all.

That is the real lesson of the project. A payments API is not defined by how it handles a correct request on a healthy network. It is defined by what it guarantees when everything around it misbehaves. Design for the timeout first; the happy path takes care of itself.

*Next in this series: idempotency in two layers — why Redis at the edge is an optimization, and the ledger is the guarantee.*
