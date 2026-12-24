---
title: "payments-grpc-lab, part 6: honest limits: what the lab doesn't do (yet)"
slug: payments-grpc-lab-6-honest-limits
date: 2026-12-23
summary: "No TLS, no streaming, no production traffic. A reference implementation is most useful when its gaps are named."
series: payments-grpc-lab
part: 6
repo: https://github.com/narditech/payments-grpc-lab
---

# Honest limits: what the lab doesn't do (yet)

A reference implementation earns trust the same way an engineer does: by naming its limits before someone else finds them. [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) is a small, production-*shaped* system — the architecture, failure semantics and tests mirror what I would build for real — but it is a lab, and this closing article is about the distance between the two.

## What is missing, on purpose and otherwise

**Security.** The gRPC channel is insecure, on a local port, with no TLS, no mTLS, no authentication and no metadata propagation. In production, service-to-service calls would run over mTLS — ideally issued by a service mesh — with auth and trace context traveling in metadata. The lab keeps this out so the failure semantics stay in focus, but nobody should copy that part.

**Observability.** There are no interceptors yet, so no per-method latency or status metrics, no distributed tracing, no health checking (`grpc.health.v1`) or reflection. The roadmap starts with a client interceptor for metrics, because the first thing production asks of a payments service is "show me your error rates by status code."

**Streaming.** All three RPCs are unary. A server-streaming `WatchTransfers` feed is designed in the contract comments but not implemented. I know where each of the four RPC types fits; I have not built streaming in this project, and the README says so.

**Smaller honesties.** The transfer status is a string, `"COMMITTED" | "DUPLICATE"`, where an enum would be more idiomatic. The deadline is per attempt rather than an end-to-end budget. Retries are hand-rolled in the client instead of declared in a service config. And the whole thing has never carried production traffic — 13 end-to-end tests and chaos knobs are evidence of behavior, not of scale.

## The road to production

The roadmap in the repository reads like the checklist I would actually follow: metrics interceptor; `WatchTransfers` streaming; a transactional outbox publishing transfer events to SQS or Kinesis, so downstream systems learn about payments reliably instead of polling; per-account rate limiting in Redis; and a real AWS deployment, with the outbox worker as a Lambda on DynamoDB Streams. One item has already left the list: the relational side of the comparison, Django plus `select_for_update`, now exists as [pix-django-lab](/articles/pix-django-lab-2-idempotency-in-django/).

Each item removes one "lab" asterisk. None of them changes the core guarantee, because the core — idempotency anchored in the same atomic write that moves the money — is already the production idea.

## Why build it this way

I built this lab to have something concrete to point at when the conversation turns to gRPC, idempotency and payment correctness — and to force myself to handle the failure cases that slide decks skip: the lost response, the wiped cache, the double-click, the slow dependency. The tests read like a list of ways money systems break, because that is what they are.

If you take one idea from this series, take the ordering: design for the timeout, anchor the invariant in the system of record, retry only what is transient and idempotent, and name your gaps out loud. The rest is engineering.

*The code is public: [github.com/narditech/payments-grpc-lab](https://github.com/narditech/payments-grpc-lab). Issues and hard questions welcome.*
