---
title: "powerapps-pix-migration-lab, part 1: Power Apps is the front door, not the ledger"
slug: powerapps-pix-migration-1-front-door-not-ledger
date: 2026-12-23
summary: "Migrating legacy applications to Microsoft 365 works when low-code owns the internal UX and engineered services keep the money rules. A Pix lab shows where the line goes."
series: powerapps-pix-migration-lab
part: 1
repo: https://github.com/narditech/powerapps-pix-migration-lab
---

# Power Apps is the front door, not the ledger

Every large organization eventually faces the same portfolio: a few dozen
legacy applications in Python, C#, SQL and older stacks, each owned by
someone who left, each still running a process the business needs. The
modern answer is often "move it to Microsoft 365 and Power Apps." That
answer is half right — and the half that is wrong is expensive.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Power Apps front door calling an engineered API through a custom connector"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="100" width="170" height="100" rx="10"/><text class="t" x="95" y="140">Power Apps</text><text class="s" x="95" y="162">Bank / Alice / Bob / Log</text><text class="s" x="95" y="180">one key per intention</text>
<rect class="box" x="300" y="100" width="170" height="100" rx="10"/><text class="t" x="385" y="140">Custom connector</text><text class="s" x="385" y="162">OpenAPI + Entra ID</text><text class="s" x="385" y="180">Idempotency-Key</text>
<rect class="box" x="580" y="30" width="170" height="90" rx="10"/><text class="t" x="665" y="68">Engineered API</text><text class="s" x="665" y="90">Python / C# on Azure</text>
<rect class="box" x="580" y="180" width="170" height="90" rx="10"/><text class="t" x="665" y="218">Outbox</text><text class="s" x="665" y="240">Azure Service Bus</text>
<path class="arr" d="M180 150 H295"/><path class="arr" d="M470 130 C520 100 530 80 575 75"/><path class="arr" d="M665 120 V175"/>
<text class="lbl" x="237" y="135">never writes a balance</text></svg><figcaption>Low-code owns the internal screens; the engineered API keeps idempotency, the ledger and the outbox.</figcaption></figure>

Power Apps is genuinely good at internal forms, list-and-detail screens,
approvals and workflow glue inside Microsoft 365. What it is not good at
is exactly-once money movement, concurrency control, heavy integration
logic, or anything that needs unit tests and code review. Migrating
everything into low-code trades a legacy problem for a governance problem.

So I built [powerapps-pix-migration-lab](https://github.com/narditech/powerapps-pix-migration-lab), taking my Pix lab — a payment API where money must move exactly once,
even on retry, double-click or a lost response — and re-platformed it on
paper the way I would do it for a real portfolio.

## The shape

The canvas app keeps the same four screens as the React front-end: Bank,
Alice, Bob, Log. But it never writes a balance. It calls the engineered
API through a **custom connector** defined in OpenAPI, authenticated with
Microsoft Entra ID. The API — Django, or Azure Functions in Python or C# —
owns validation, the idempotency key, the ledger transaction and the
transactional outbox that publishes to Azure Service Bus.

The idempotency contract survives the migration unchanged: the app
generates one key per payment *intention*, shows it on screen, and reuses
it on every retry. Same key, same payload: replay. Same key, different
amount: 422. Insufficient funds: rejected without burning the key. Power
Fx handles the button; the database unique constraint remains the final
arbiter.

Operational data — audit log, migration tracking, notifications — lives
in SharePoint or Dataverse and Power Automate, where low-code shines.
Money truth does not. If the audit list and the API ever disagree, the
API wins, by design.

## Honest status

This is architecture, blueprints and tested reference code — **not** a
deployed tenant app. No canvas app has been imported, no connector
registered. The repository says so plainly, because a migration pattern
you cannot distinguish from a delivery claim is marketing, not
engineering.

**Update, December 27, 2026:** the two Azure Functions, in Python and in
C#, have now run on Azure, for one day, on one Azure SQL database.
[Part 3](/articles/powerapps-pix-migration-3-two-languages-one-payment/)
shows what passed and where the two languages did not agree. The canvas
app and the connector are still a blueprint.

*Next: the phased plan — inventory, pilot, waves, governance — for moving
a whole portfolio without losing control.*
