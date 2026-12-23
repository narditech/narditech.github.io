---
title: "pix-django-lab, part 3: the transactional outbox: no dual-write lies"
slug: pix-django-lab-3-transactional-outbox-service-bus
date: 2026-12-23
summary: "Writing to the database and publishing to Azure Service Bus can't be one atomic act. The outbox pattern makes them behave like one."
series: pix-django-lab
part: 3
repo: https://github.com/narditech/pix-django-lab
---

# The transactional outbox: no dual-write lies

A committed payment is not the end of the story. Other systems need to know: notifications, statements, fraud checks, the Log screen in this lab's front-end. In the lab's production shape, those consumers learn about payments from Azure Service Bus. Which raises a deceptively simple question: how do you write to the database *and* publish a message, reliably?

## The dual-write trap

The naive implementation does both, one after the other:

```python
with transaction.atomic():
    debit(alice); credit(bob); save(payment)
service_bus.send(PaymentCompleted(payment.id))
```

Every ordering of these two writes has a failure window. Publish after commit, and a crash between the two loses the event forever — Bob has the money, nobody was told. Publish before commit, and a rollback announces a payment that never happened. There is no order that fixes this, because the database and the broker do not share a transaction. This is the dual-write problem, and it is the source of a remarkable share of "impossible" inconsistencies in production systems.

## Write the event where the money is

The transactional outbox removes the second write from the request path. Inside the same `transaction.atomic()` that debits Alice and credits Bob, the API inserts a row into an `outbox_events` table: event type (`pix.payment.committed`), payload, the payment id, a `published_at` that starts out null. The event now exists if and only if the payment exists — atomicity the database already guarantees.

A separate publisher process does the publishing. It claims a batch of unpublished rows under a short lease, publishes each one *outside* any database transaction, then marks it published:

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
</style><svg viewBox="0 0 760 280" role="img" aria-label="Transactional outbox: Django writes payment and outbox row in one transaction; a publisher sends to Azure Service Bus"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="100" width="150" height="80" rx="10"/><text class="t" x="85" y="132">Django + DRF</text><text class="s" x="85" y="154">POST /api/pix/payments/</text>
<rect class="box" x="230" y="55" width="200" height="170" rx="10"/><text class="t" x="330" y="85">One transaction</text><text class="s" x="330" y="112">debit Alice · credit Bob</text><text class="s" x="330" y="134">payment + unique key</text><text class="s" x="330" y="156">outbox event row</text><text class="lbl" x="330" y="190">commit — or nothing</text>
<rect class="box" x="490" y="100" width="110" height="80" rx="10"/><text class="t" x="545" y="132">Publisher</text><text class="s" x="545" y="154">claims, then sends</text>
<rect class="box" x="640" y="100" width="110" height="80" rx="10"/><text class="t" x="695" y="130">Service Bus</text><text class="s" x="695" y="152">pix-payment-events</text>
<path class="arr" d="M160 140 H225"/><path class="arr" d="M430 140 H485"/><path class="arr" d="M600 140 H635"/>
<text class="s" x="380" y="258">The event exists if and only if the payment exists</text>
</svg><figcaption>The transactional outbox: one atomic write, then a publisher delivers at-least-once.</figcaption></figure>

The claim is a lease, not a long lock: a drain pass stamps `claimed_at` on a batch inside a short transaction — `select_for_update(skip_locked=True)` where the backend supports it, so parallel publisher replicas take disjoint batches — then publishes with no locks held, then marks rows published. A crashed publisher's claims expire after a minute and the rows become claimable again; failures record `attempts` and `last_error` and stay pending for the next pass. The transport is one environment variable: a console/fake transport for the demo and tests, the real Azure Service Bus SDK path in production, same drain code either way.

## At-least-once is the honest guarantee

The outbox does not make publishing exactly-once; nothing can. If the publisher sends the message and crashes before marking the row published, it will send the same event again on restart. The order is deliberate — publish first, mark second — because the alternative can *lose* events, which is the one outcome payments must not have. Delivery is at-least-once, so consumers must be idempotent: the same lesson as the payment API, one level down.

Two defenses combine. The publisher sets the Service Bus `message_id` to the outbox event's id, and the queue has duplicate detection enabled, so the broker can drop obvious repeats within its window. But that window is finite, so it is an optimization, not the guarantee. The guarantee is on the consumer side: record processed event ids under a unique constraint, and ignore — politely, successfully — any event already seen. Sound familiar? It is the idempotency key from the previous article, wearing a different hat.

Ordering deserves the same honesty. Events for different payments may arrive out of order; if a consumer needs per-account ordering, Service Bus sessions keyed by account id provide it, at a throughput cost. The lab's Log screen doesn't need it, so the lab doesn't pay for it.

The principle to keep: **never write to two systems and hope.** Write once, atomically, to the system of record, and let a publisher turn that fact into messages — accepting duplicates and designing consumers that shrug them off.

*Next: the Azure shape — Service Bus, Azure SQL and Bicep, with no clicking in the portal.*
