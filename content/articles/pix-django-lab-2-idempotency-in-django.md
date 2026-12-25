---
title: "pix-django-lab, part 2: idempotency in Django: the unique constraint is the guarantee"
slug: pix-django-lab-2-idempotency-in-django
date: 2026-12-23
summary: "Atomic transactions, concurrent duplicates and 422 on key reuse. Anchoring exactly-once in the database instead of a cache."
series: pix-django-lab
part: 2
repo: https://github.com/narditech/pix-django-lab
---

# Idempotency in Django: the unique constraint is the guarantee

In the previous article, Alice's payment intention carried an idempotency key. This one is about where that key is enforced. The short answer: in the database, under a unique constraint, inside the same transaction that moves the money. Everything else — headers, status codes, friendly replays — is presentation.

## The key lives on the payment row

The lab does not keep a separate idempotency table. The `Payment` row itself carries `idempotency_key` with `unique=True`, plus a `request_fingerprint`: a SHA-256 of the canonical payload, with the amount normalized so `"12.3"` and `"12.30"` are the same intention. The fingerprint matters because the same key arriving with a *different* body is not a retry — it is a client bug or an attack. That case gets `422` (`idempotency_key_conflict`), never a silent replay of an answer to a question nobody asked.

Validation order matters too. The payload is validated before anything is written, so a malformed request doesn't burn a key the client may legitimately reuse after fixing the body. The same goes for insufficient funds: that rejection writes nothing and does not spend the key, so a corrected retry with the same key still works. Only a committed payment claims the key — and only a committed payment is ever replayed.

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
</style><svg viewBox="0 0 760 300" role="img" aria-label="Two concurrent requests with the same key race; the unique constraint lets one commit and the other replays"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="55" width="170" height="70" rx="10"/><text class="t" x="95" y="85">Request A</text><text class="s" x="95" y="107">same key, same body</text>
<rect class="box" x="10" y="175" width="170" height="70" rx="10"/><text class="t" x="95" y="205">Request B</text><text class="s" x="95" y="227">double-click / retry</text>
<rect class="box" x="300" y="105" width="190" height="90" rx="10"/><text class="t" x="395" y="138">UNIQUE constraint</text><text class="s" x="395" y="160">on idempotency_key</text><text class="lbl" x="395" y="182">the database decides</text>
<rect class="box" x="590" y="55" width="160" height="70" rx="10"/><text class="t" x="670" y="85">201 COMMITTED</text><text class="s" x="670" y="107">money moves once</text>
<rect class="box" x="590" y="175" width="160" height="70" rx="10"/><text class="t" x="670" y="200">200 replay</text><text class="s" x="670" y="222">Idempotent-Replayed: true</text>
<path class="arr" d="M180 90 C240 105 260 125 295 140"/><path class="arr" d="M180 210 C240 195 260 175 295 160"/>
<path class="arr" d="M490 135 C540 115 555 100 585 92"/><path class="dash" d="M490 165 C540 185 555 200 585 208"/>
<text class="s" x="380" y="278">Same key + different body is not a replay — it is a 422</text>
</svg><figcaption>Concurrent duplicates: application checks race, the unique constraint does not.</figcaption></figure>

## One transaction, or it didn't happen

Execution happens inside `transaction.atomic()`: lock both accounts with `select_for_update()` (always in a consistent order, by account slug, so Alice→Bob and Bob→Alice queue instead of deadlocking each other), re-check the key inside the lock, check the balance, debit, credit, insert the payment and the outbox event. Commit, and all of it exists. Roll back, and none of it does. There is no state where money moved but the key wasn't recorded — which is precisely the state that makes retries dangerous.

Amounts are `Decimal` end to end, stored in `DecimalField(14, 2)`, and travel as strings in JSON. A JSON number with decimals is rejected with `400`: `12.34` has no exact float representation, and importing that error into a ledger is unrecoverable. (A whole number such as `12` is accepted, because an integer is exact.) Floats never touch money, in the API or anywhere else.

## Concurrent duplicates: let the database decide

The interesting case is not the polite retry minutes later. It is the double-click: two identical requests, same key, in flight at the same time. Both check "does this key exist?", both see nothing, both proceed. Any check-then-act logic in Python loses this race.

So the code layers its defenses and lets the database have the last word. A fast-path lookup replays plain retries. The account row locks serialize most races, and the key is re-checked inside the lock, so a duplicate that waited sees the winner's payment and replays it. Whatever still races hits the unique constraint: the loser's insert raises `IntegrityError`, which is caught *outside* the atomic block — inside it, Django would refuse further queries on the broken transaction — and converted into a replay, or a `422` if the fingerprint differs. Never a `500`, never a double debit. An eight-thread test fires the same intention concurrently and asserts exactly one commit.

**Update, December 25, 2026:** the first CI run found a different concurrency failure, on SQLite. Five payments sent at once could fail with `database is locked` and answer `500`, because a SQLite transaction that starts with a read fails at once when another one is writing. [Pull request #4](https://github.com/narditech/pix-django-lab/pull/4) sets `transaction_mode: IMMEDIATE`, so those transactions wait for the write lock instead. With a delay added inside the transaction, the concurrency tests failed in 10 of 15 runs before the change and in 0 of 15 after it. PostgreSQL and Azure SQL are not affected by this SQLite write-lock behavior.

## Why not Redis?

A cache at the edge can make replays faster, and in a larger system I would add one. But a cache can be flushed, evicted or lost in a failover. If the only record of "this payment already happened" lives there, losing the cache means the next retry pays again. Caches optimize; systems of record guarantee. In this lab the guarantee sits in PostgreSQL locally and Azure SQL in the cloud shape — unique constraints and transactions behave the same in both, which is exactly why they are the right foundation.

*Next: the transactional outbox — publishing to Azure Service Bus without dual-write lies.*
