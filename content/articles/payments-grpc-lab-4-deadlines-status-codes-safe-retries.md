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


## Every call has a deadline

The edge calls the ledger with a 2-second deadline per attempt. A deadline is an absolute budget, not a suggestion: when it expires, the client stops waiting and gets `DEADLINE_EXCEEDED`. Without deadlines, a slow dependency holds connections and threads hostage, and slowness cascades upward until the whole system is queuing behind its sickest component.

The lab makes this tangible with chaos knobs. Set `LEDGER_DELAY_MS=1500` and every ledger call sleeps; set it above the deadline and you watch the edge give up, retry, and eventually answer `503` — while the idempotency key ensures that whenever the client comes back, the money still moves at most once.

One honest limitation: the deadline is per attempt, so the worst case is roughly three attempts times two seconds plus backoff, not a single end-to-end budget. A production version should propagate one deadline across the whole operation. Naming that gap is part of the design.

## Status codes decide what is retryable

gRPC has its own status vocabulary, and the ledger maps domain errors onto it precisely: `NOT_FOUND` for unknown accounts, `FAILED_PRECONDITION` for insufficient funds, `ALREADY_EXISTS` for key reuse with a different payload, `INVALID_ARGUMENT` for validation, `UNAVAILABLE` for transient failure, including a transfer that DynamoDB cancels because another one touched the same account at the same instant.

That vocabulary lets the client make a principled retry decision. Only `UNAVAILABLE` and `DEADLINE_EXCEEDED` are retried — the transient ones. A business error like insufficient funds will not fix itself in 200 milliseconds, so retrying it is pure waste; instead it is final, cached at the edge, and replayed to future retries. Transient errors do the opposite: the edge answers `503` and releases the idempotency key so the client can try again cleanly.

The edge then translates gRPC statuses back to HTTP — `NOT_FOUND` to 404, `FAILED_PRECONDITION` to 422, `ALREADY_EXISTS` to 422 when a payment reuses a key and to 409 when an account already exists, `INVALID_ARGUMENT` to 400, the rest to 503 — so each boundary speaks its own language while the semantics survive the translation.

## Backoff with jitter, because fleets are real

Retries use exponential backoff with full jitter, up to three attempts. The jitter is not decoration: without it, a hundred clients that failed together retry together, in waves, recreating the overload that caused the failure — the thundering herd. Randomizing the wait spreads the load the way the system needs.

And underneath all of it sits the precondition that makes any of this safe: the operation is idempotent end to end. Retrying a payment is only acceptable because the ledger will answer `DUPLICATE` instead of debiting twice. Deadlines bound the wait, status codes classify the failure, jitter spreads the load — but idempotency is what makes the retry correct.

*Next: the double-entry ledger and the single atomic transaction behind every transfer.*
