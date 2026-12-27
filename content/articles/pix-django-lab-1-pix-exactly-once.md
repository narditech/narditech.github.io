---
title: "pix-django-lab, part 1: Pix, exactly once: the timeout is the hard part"
slug: pix-django-lab-1-pix-exactly-once
date: 2026-12-23
summary: "Pix settles in seconds, around the clock. When the response is lost, idempotency keys are what stand between a retry and a double payment."
series: pix-django-lab
part: 1
repo: https://github.com/narditech/pix-django-lab
---

# Pix, exactly once: the timeout is the hard part

Pix changed what Brazilians expect from a payment: money moves in seconds, at any hour, on any day, identified by a key as simple as a phone number or an e-mail address. That speed is exactly what makes its failure modes interesting. When a Pix payment times out, there is no "wait for the batch tonight" — the money either moved already, or it didn't, and the client staring at a spinner does not know which.

That ambiguity is what I built [pix-django-lab](https://github.com/narditech/pix-django-lab) to explore: a production-shaped simulation of a Pix-style flow — Django + DRF API, PostgreSQL locally (Azure SQL in the cloud shape), a transactional outbox publishing to Azure Service Bus, Bicep infrastructure, and a React + TypeScript front-end with Bank, Alice, Bob and Log screens. The goal in one sentence: **a payment intention executes exactly once, even when the client retries, double-clicks, or never sees the response.**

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
</style><svg viewBox="0 0 760 320" role="img" aria-label="A timeout hides three realities; one safe retry with the same Idempotency-Key resolves all of them"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="120" width="150" height="80" rx="10"/><text class="t" x="85" y="152">Alice</text><text class="s" x="85" y="174">POST /api/pix/payments/</text>
<rect class="box" x="290" y="15" width="200" height="62" rx="10"/><text class="t" x="390" y="42">Never arrived</text><text class="s" x="390" y="62">safe to execute</text>
<rect class="box" x="290" y="129" width="200" height="62" rx="10"/><text class="t" x="390" y="156">Arrived and failed</text><text class="s" x="390" y="176">safe to execute</text>
<rect class="box" x="290" y="243" width="200" height="62" rx="10"/><text class="t" x="390" y="270">Committed, reply lost</text><text class="s" x="390" y="290">must NOT execute again</text>
<rect class="box" x="600" y="120" width="150" height="80" rx="10"/><text class="t" x="675" y="148">Safe retry</text><text class="s" x="675" y="170">same Idempotency-Key</text><text class="s" x="675" y="188">replay or execute once</text>
<path class="arr" d="M160 145 C220 110 240 70 285 50"/><path class="arr" d="M160 160 H285"/><path class="arr" d="M160 180 C220 215 240 250 285 270"/>
<path class="dash" d="M490 46 C550 60 570 105 600 135"/><path class="dash" d="M490 160 H595"/><path class="dash" d="M490 274 C550 260 570 215 600 190"/>
<text class="lbl" x="225" y="105">timeout: which one?</text>
</svg><figcaption>One timeout, three realities. The idempotency key makes the retry safe in all of them.</figcaption></figure>

## Why a timeout is worse than an error

An error is information. "Insufficient funds" tells the client the payment did not happen. A timeout is the absence of information, and it hides three very different realities: the request never arrived; it arrived and failed; or — the dangerous case — it arrived, committed, and only the response was lost.

The client then faces two bad options. Retry, and risk paying Bob twice. Don't retry, and risk telling Alice her payment failed when Bob already has the money. In a system where settlement takes seconds, both mistakes are visible immediately, and neither is acceptable.

Real Pix answers this at scheme level with a unique end-to-end identifier per transaction, so a payment can be traced rather than blindly repeated. The lab applies the same instinct at the API level: the client generates an **idempotency key** per payment *intention* — one key when Alice decides to pay Bob R$ 50, reused on every retry of that decision, never for a different payment.

## Effectively once, honestly stated

Exactly-once delivery over a network is impossible; messages can always be lost. What payment systems build is *effectively* once: at-least-once delivery combined with idempotent processing, so the effect on balances happens a single time no matter how many times the request arrives.

That takes three ingredients. First, the intention carries a unique identity — the idempotency key, created with the intention, not per attempt. Second, the system records that identity atomically with the money movement, so there is no window where money moved but the record didn't. Third, a repeated request is answered from that record — a replay of the original payment — instead of being executed again.

In the lab, Alice's browser generates a UUID when she starts composing a payment and sends it as the `Idempotency-Key` header. The API stores that key under a unique constraint on the payment row itself, in the same database transaction that debits Alice, credits Bob and writes the outbox event. If the response is lost and she retries, the database itself refuses a second execution, and the API returns the original payment with `Idempotent-Replayed: true`, so the front-end can show exactly what happened.

## What this series covers

The next articles take the mechanism apart: idempotency in Django, the transactional outbox, the Azure shape in Bicep, and a front-end that makes replays visible. Then come the honest limits — a simulation, with no connection to the real Pix scheme, no PSP, no DICT lookup — and, in part 7, the same lab on Oracle Cloud. The lab's tests are organized around the failure cases, including eight concurrent duplicates of the same intention asserting exactly one commit.

A payments API is defined by what it guarantees when the response disappears. Design for the timeout first.

*Next in this series: idempotency in Django — unique constraints, `atomic`, and why the database, not a cache, is the guarantee.*
