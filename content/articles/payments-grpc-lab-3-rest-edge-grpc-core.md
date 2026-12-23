---
title: "payments-grpc-lab, part 3: rEST at the edge, gRPC in the core"
slug: payments-grpc-lab-3-rest-edge-grpc-core
date: 2026-12-23
summary: "Browsers want HTTP/JSON; ledgers want contracts. Choosing the protocol per boundary instead of per fashion."
series: payments-grpc-lab
part: 3
repo: https://github.com/narditech/payments-grpc-lab
---

# REST at the edge, gRPC in the core

One of the first decisions in [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) was not to pick a single protocol, but to pick one per boundary: REST/JSON where the outside world connects, gRPC where services talk to each other. That split is not indecision. Each side of the system has a different audience, and the protocols serve those audiences differently.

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


## The edge is a public surface

The `payments` service is a FastAPI application exposing `POST /payments`, `POST /accounts` and `GET /accounts/{id}`. Its clients are browsers, mobile apps and external integrators. For them, HTTP and JSON are the lingua franca: debuggable with curl, cacheable by standard infrastructure, readable in a log line at 3 a.m. Amounts enter as decimal strings like `"12.34"` and are validated with Python's `Decimal` — never floats, anywhere in the system.

REST also carries the idempotency contract naturally: an `Idempotency-Key` header, standard status codes, and a replay marker header. Nothing exotic for a client to implement.

## The core is a contract surface

Between the edge and the ledger, the audience changes. Both sides are mine, both deploy together, and what matters is that they can never silently disagree about the shape of a transfer. That is exactly what gRPC gives: a `.proto` file as the single source of truth, generated typed stubs for client and server, and binary serialization over HTTP/2.

The contract, `proto/ledger.proto`, defines a `Ledger` service with three unary RPCs — `CreateAccount`, `Transfer`, `GetBalance` — in a versioned package, `ledger.v1`. Money travels as `int64` minor units plus an ISO-4217 currency code: 1234 means 12.34. The `transfer_id` field carries the idempotency key into the core, which is what makes the ledger's guarantee possible.

Contract discipline also means evolution discipline. Field numbers are forever: a removed field's number is marked `reserved`, never reused. Adding fields is backward compatible. A breaking change becomes `ledger.v2` while old clients keep working. With JSON, these rules are conventions; with protobuf, the compiler enforces most of them.

## The honest trade-offs

gRPC is not free. Payloads are not human-readable, browser support needs a proxy, and long-lived HTTP/2 connections make naive load balancing concentrate traffic on one backend — you need client-side balancing or an L7 proxy such as Envoy. For a public API, those costs buy little. For a ledger, where a malformed request is a financial incident, they buy a great deal.

The server side has its own detail worth noting: handlers are async with `grpc.aio`, but boto3 is synchronous, so DynamoDB calls run through `asyncio.to_thread` to avoid blocking the event loop and stalling unrelated RPCs. Small thing, real consequence.

The takeaway is not "gRPC beats REST" or the reverse. It is that protocol choice is a boundary decision. Public edge: optimize for compatibility and debuggability. Internal core: optimize for contract strength, deadlines and status codes — which happen to be the subject of the next article.

*Next: deadlines, status codes, and why retries are only safe when the operation is idempotent.*
