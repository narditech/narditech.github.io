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
