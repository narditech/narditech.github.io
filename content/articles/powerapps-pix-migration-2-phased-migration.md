---
title: "powerapps-pix-migration-lab, part 2: Migrating 25 legacy apps to Power Apps, in phases"
slug: powerapps-pix-migration-2-phased-migration
date: 2026-12-23
summary: "Inventory, pilot, waves, governance: a phased plan for moving a legacy portfolio to Microsoft 365 without turning low-code into shadow IT."
series: powerapps-pix-migration-lab
part: 2
repo: https://github.com/narditech/powerapps-pix-migration-lab
---

# Migrating 25 legacy apps to Power Apps, in phases

"Move it to Power Apps" is not a plan. For a portfolio of roughly 25
legacy applications — Python, C#, SQL and other stacks — the plan that
works has four phases, and the first one writes no code at all.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 240" role="img" aria-label="Four migration phases: inventory, pilot, waves, governance"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="70" width="160" height="100" rx="10"/><text class="t" x="90" y="110">0 Inventory</text><text class="s" x="90" y="132">retire / native</text><text class="s" x="90" y="150">hybrid / stay</text>
<rect class="box" x="210" y="70" width="160" height="100" rx="10"/><text class="t" x="290" y="110">1 Pilot</text><text class="s" x="290" y="132">one hybrid app</text><text class="s" x="290" y="150">full ALM path</text>
<rect class="box" x="410" y="70" width="160" height="100" rx="10"/><text class="t" x="490" y="110">2 Waves</text><text class="s" x="490" y="132">3-6 apps at a time</text><text class="s" x="490" y="150">parallel run</text>
<rect class="box" x="610" y="70" width="140" height="100" rx="10"/><text class="t" x="680" y="110">3 Governance</text><text class="s" x="680" y="132">DLP, pipelines</text><text class="s" x="680" y="150">licensing, roles</text>
<path class="arr" d="M170 120 H205"/><path class="arr" d="M370 120 H405"/><path class="arr" d="M570 120 H605"/></svg><figcaption>The four phases. Governance is phase 3 on paper and day one in practice.</figcaption></figure>

## Phase 0: inventory and classification

For each application: owner, users, stack, data sensitivity,
integrations, criticality. Then one of four buckets. **Retire** what is
unused. **Power Apps native** for forms, lists and approvals.
**Hybrid** — Power Apps front door, engineered Python/C# services on
Azure behind a custom connector — for anything with real rules.
**Stay engineered** for the complex and regulated, integrated with
Microsoft 365 via Graph API instead of re-platformed. The deliverable is
a scored backlog, not a demo.

## Phase 1: pilot

One low-risk, high-visibility hybrid app, built end to end: canvas app,
custom connector, engineered API, audit data in Dataverse or SharePoint,
one Power Automate flow, dev/test/prod environments, ALM pipeline. The
pilot's real product is the reusable pattern — connector template,
security roles, naming, pipeline — plus measured licensing consumption.

[powerapps-pix-migration-lab](https://github.com/narditech/powerapps-pix-migration-lab) is the reference pattern for this phase: the app
shows Bank/Alice/Bob/Log, the API keeps idempotency and the ledger, the
outbox feeds Service Bus, and a flow notifies operations in Teams.

## Phase 2: waves

Migrate in waves of three to six apps by department or process. Data
migration with validation counts, parallel run where money or compliance
is involved, training, cutover, rollback plan. Legacy code that survives
as Azure services gets tests and CI during the move — migration is the
cheapest moment to pay that debt.

## Phase 3: governance, from day one

Separate environments, solutions promoted by pipeline with source in git,
DLP policies on connector combinations, premium licensing budgeted per
app before build, Entra ID groups and Dataverse security roles, auditing
on. Low-code without this is shadow IT with better branding.

## Honest limits

On the Microsoft 365 side, the lab behind this article is still a
blueprint, not a deployed tenant. The next proof step there is building the
four screens in a trial tenant and running the Alice/Bob/replay script
inside Power Apps — and publishing what breaks. Until then: design, labeled
as design.

**Update, December 27, 2026:** the engineered side is no longer only a
design. The payment functions, in Python and in C#, ran on Azure for one
day, and [part 3](/articles/powerapps-pix-migration-3-two-languages-one-payment/)
shows what passed and what did not agree.
