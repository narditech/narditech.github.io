---
title: "pix-django-lab, part 6: honest limits: from Pix simulation to production"
slug: pix-django-lab-6-honest-limits-production-roadmap
date: 2026-12-23
summary: "No PSP, no DICT, no real money. What the lab deliberately doesn't do — and what compensation, reconciliation and a real integration would require."
series: pix-django-lab
part: 6
repo: https://github.com/narditech/pix-django-lab
---

# Honest limits: from Pix simulation to production

A reference implementation earns trust the same way an engineer does: by naming its limits before someone else finds them. This lab is production-*shaped* — the idempotency, outbox and infrastructure patterns are the ones I would use for real — but it is a simulation, and this article is about the distance between the two.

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
</style><svg viewBox="0 0 760 280" role="img" aria-label="The lab core that survives to production, and the production layers still missing around it"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="90" width="220" height="110" rx="10"/><text class="t" x="120" y="122">The lab core</text><text class="s" x="120" y="146">unique key · atomic write</text><text class="s" x="120" y="168">outbox · Decimal money</text>
<rect class="box" x="300" y="30" width="200" height="62" rx="10"/><text class="t" x="400" y="57">Auth + KYC + limits</text><text class="s" x="400" y="77">missing, on purpose</text>
<rect class="box" x="300" y="114" width="200" height="62" rx="10"/><text class="t" x="400" y="141">Compensation</text><text class="s" x="400" y="161">reversals, not edits</text>
<rect class="box" x="300" y="198" width="200" height="62" rx="10"/><text class="t" x="400" y="225">Reconciliation</text><text class="s" x="400" y="245">ledger vs settlement files</text>
<rect class="box" x="575" y="90" width="175" height="110" rx="10"/><text class="t" x="662" y="122">Real Pix</text><text class="s" x="662" y="146">PSP · SPI · DICT</text><text class="s" x="662" y="168">QR · end-to-end id</text>
<path class="arr" d="M230 120 C265 95 270 75 295 62"/><path class="arr" d="M230 145 H295"/><path class="arr" d="M230 170 C265 195 270 215 295 228"/>
<path class="dash" d="M500 145 H570"/>
<text class="lbl" x="380" y="20">the core survives unchanged; everything around it is the work</text>
</svg><figcaption>From simulation to production: keep the invariant, add the disciplines around it.</figcaption></figure>

## What is missing, on purpose and otherwise

**It is not connected to Pix.** There is no PSP, no settlement through the SPI, no DICT key lookup, no end-to-end identifier issued by the scheme, no QR code payloads, no refunds through the official return flow. Alice and Bob are rows in a table; their "Pix keys" resolve inside the lab. Everything about the real scheme's rules — participants, cut-off behaviors, dispute and return deadlines — is out of scope, and the README says so.

**There is no customer-facing security.** No authentication worth the name — anyone can pay as Alice — no KYC, no transaction limits, no fraud screening, no device binding. The Bank screen happily shows everyone's balances. That is a feature for learning and would be an incident in production. The balance is also a mutable column, not a double-entry ledger: production appends balanced ledger entries and derives or caches balances from them, while the column here keeps the demo legible with transfers still atomic and locked.

**Failure handling stops at the lab's boundary.** Idempotency keys never expire, so key retention is untested. The Service Bus queue dead-letters on expiration, but there is no dead-letter replay tooling, no alerting on outbox backlog, no on-call dashboard. Observability is the Log screen and the outbox `attempts`/`last_error` columns — charming, and insufficient. CI runs the tests on SQLite and PostgreSQL, not on SQL Server.

**Update, December 25, 2026:** the first version of this article said that the Bicep template had only been compiled. Since then I have deployed it to a real Azure subscription, validated the lab end to end and deleted it the same day. I did not leave it online, because that cost makes no sense for a proof of concept. [Part 4](/articles/pix-django-lab-4-azure-shape-bicep/#one-day-on-azure) has the results. It was one run on one day: load, a Service Bus outage and several publisher replicas were not tested.

**Update, December 27, 2026:** the lab has now also run on Oracle Cloud, for one day, and CI tests it against Oracle Database on every change. [Part 7](/articles/pix-django-lab-7-oracle-cloud-what-changed/) shows what had to change.

## Compensation and reconciliation: the grown-up topics

The deepest gap is conceptual. Inside the lab, a payment is one database transaction, so it either commits or it doesn't. The moment real external systems participate — a PSP, a core banking ledger, a notification provider — atomicity ends, and two disciplines replace it.

The first is **compensation**: a committed payment is never edited or deleted. When money must go back — a Pix *devolução*, a mistaken transfer, a downstream failure after commit — the correction is a new compensating payment in the opposite direction, with its own idempotency key and a reference to the original, so the ledger tells the whole story and every step is itself retry-safe. Sagas are just this idea with a name and a state machine.

The second is **reconciliation**: a scheduled, boring, essential process that compares what your system believes with what the outside world reports — settlement files, PSP statements, balance snapshots — parks breaks in a suspense account instead of forcing balances, and surfaces every mismatch for investigation. Idempotency prevents duplicates you cause; reconciliation catches the discrepancies you didn't. A payments system without reconciliation is not finished, however elegant its API.

## The road to production

If this lab grew up, the order would be: real authentication and authorization, with keys scoped per client; key expiry matched to client retry behavior; a double-entry ledger under the balance; dead-letter queues with replay tooling and outbox-lag alerts; logging, tracing and metrics on replay rates; a compensation flow; a reconciliation job; and only then integration with a real PSP's Pix APIs.

Notice what is *not* on that list: changing the core. The unique constraint, the atomic write, the outbox, the idempotent consumer — those survive the journey unchanged, because they were never lab shortcuts. They are the production ideas, at lab scale.

## Why build it this way

I built this to force the failure cases slide decks skip: the lost response, the double-click, the publisher crash, the duplicate event. If you take one ordering from this series: design for the timeout, anchor the invariant in the system of record, publish through an outbox, make consumers idempotent, name your gaps out loud. The rest is engineering.

*The code is public: [github.com/narditech/pix-django-lab](https://github.com/narditech/pix-django-lab). Issues and hard questions welcome — especially the ones that start with "but what happens when…"*
