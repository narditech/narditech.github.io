---
title: "payments-grpc-lab, part 4: deadlines, status codes, and safe retries"
slug: payments-grpc-lab-4-deadlines-status-codes-safe-retries
date: 2026-12-23
summary: "Retry only what is transient, only when it is idempotent, and always with jitter. The failure semantics of the lab."
series: payments-grpc-lab
part: 4
repo: https://github.com/narditech/payments-grpc-lab
---

# Deadlines, status codes, and safe retries

Retries are where payment systems go to die. A client that retries a non-idempotent operation can pay twice; a fleet that retries in sync can knock over the service it is trying to reach. In [payments-grpc-lab](https://github.com/narditech/payments-grpc-lab), retry behavior is designed as carefully as the transfer itself, around three mechanisms: deadlines, status codes, and idempotency.

## Every call has a deadline

The edge calls the ledger with a 2-second deadline per attempt. A deadline is an absolute budget, not a suggestion: when it expires, the client stops waiting and gets `DEADLINE_EXCEEDED`. Without deadlines, a slow dependency holds connections and threads hostage, and slowness cascades upward until the whole system is queuing behind its sickest component.

The lab makes this tangible with chaos knobs. Set `LEDGER_DELAY_MS=1500` and every ledger call sleeps; set it above the deadline and you watch the edge give up, retry, and eventually answer `503` — while the idempotency key ensures that whenever the client comes back, the money still moves at most once.

One honest limitation: the deadline is per attempt, so the worst case is roughly three attempts times two seconds plus backoff, not a single end-to-end budget. A production version should propagate one deadline across the whole operation. Naming that gap is part of the design.

## Status codes decide what is retryable

gRPC has its own status vocabulary, and the ledger maps domain errors onto it precisely: `NOT_FOUND` for unknown accounts, `FAILED_PRECONDITION` for insufficient funds, `ALREADY_EXISTS` for key reuse with a different payload, `INVALID_ARGUMENT` for validation, `UNAVAILABLE` for transient failure.

That vocabulary lets the client make a principled retry decision. Only `UNAVAILABLE` and `DEADLINE_EXCEEDED` are retried — the transient ones. A business error like insufficient funds will not fix itself in 200 milliseconds, so retrying it is pure waste; instead it is final, cached at the edge, and replayed to future retries. Transient errors do the opposite: the edge answers `503` and releases the idempotency key so the client can try again cleanly.

The edge then translates gRPC statuses back to HTTP — `NOT_FOUND` to 404, `FAILED_PRECONDITION` to 422, `ALREADY_EXISTS` to 409, the rest to 503 — so each boundary speaks its own language while the semantics survive the translation.

## Backoff with jitter, because fleets are real

Retries use exponential backoff with full jitter, up to three attempts. The jitter is not decoration: without it, a hundred clients that failed together retry together, in waves, recreating the overload that caused the failure — the thundering herd. Randomizing the wait spreads the load the way the system needs.

And underneath all of it sits the precondition that makes any of this safe: the operation is idempotent end to end. Retrying a payment is only acceptable because the ledger will answer `DUPLICATE` instead of debiting twice. Deadlines bound the wait, status codes classify the failure, jitter spreads the load — but idempotency is what makes the retry correct.

*Next: the double-entry ledger and the single atomic transaction behind every transfer.*
