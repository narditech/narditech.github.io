---
title: "payments-grpc-lab, part 5: the double-entry ledger: one transaction per transfer"
slug: payments-grpc-lab-5-double-entry-ledger
date: 2026-12-23
summary: "Debit, credit and transfer record in a single conditional DynamoDB transaction. Money is never created or destroyed, only moved."
series: payments-grpc-lab
part: 5
repo: https://github.com/narditech/payments-grpc-lab
---

# The double-entry ledger: one transaction per transfer

A ledger is not a table of balances. It is the authoritative record of who has what and how it got that way — and the oldest idea in accounting still governs how it should work: double entry. Every transfer is two balanced movements, a debit and a credit of the same amount, summing to zero. Money is never created or destroyed inside the system; it only moves.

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
</style><svg viewBox="0 0 760 340" role="img" aria-label="Double-entry transfer as one atomic DynamoDB transaction with three conditional writes"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="30" y="60" width="170" height="90" rx="10"/><text class="t" x="115" y="95">Account A</text><text class="s" x="115" y="118">−200.00 debit</text><text class="s" x="115" y="136">if balance ≥ amount</text>
<rect class="box" x="560" y="60" width="170" height="90" rx="10"/><text class="t" x="645" y="95">Account B</text><text class="s" x="645" y="118">+200.00 credit</text><text class="s" x="645" y="136">if account exists</text>
<path class="arr" d="M200 105 H555"/><text class="lbl" x="380" y="92">200.00 moves — never created, never destroyed</text>
<rect class="accent" x="180" y="195" width="400" height="105" rx="12"/>
<text class="t" x="380" y="225">One DynamoDB transaction</text>
<text class="s" x="380" y="250">TransactWriteItems · all three writes, or none</text>
<text class="s" x="380" y="272">1 put transfer record (attribute_not_exists)</text>
<text class="s" x="380" y="290">2 debit A · 3 credit B — same currency</text>
<path class="dash" d="M115 150 V240 H175"/><path class="dash" d="M645 150 V240 H585"/>
</svg><figcaption>Double entry, literally: debit, credit and transfer record in a single conditional transaction — summing to zero.</figcaption></figure>


[payments-grpc-lab](https://github.com/narditech/payments-grpc-lab) implements that idea literally. The gRPC `ledger` service is the source of truth for balances, and each transfer is **one** DynamoDB transaction, `TransactWriteItems`, containing three conditional writes:

1. **Put the transfer record**, conditional on `attribute_not_exists(transfer_id)`. This is the idempotency anchor: the same transfer can never be recorded twice.
2. **Debit the source account**, conditional on the balance covering the amount and the currency matching.
3. **Credit the destination account**, conditional on the account existing and the currency matching.

All three apply, or none do. There is no interleaving in which the debit lands and the credit doesn't, no partial transfer for a reconciliation job to find later, no window where the money is in flight between two writes. Atomicity is not a cleanup strategy; it is the absence of the problem.

## Conditions do the guarding

Notice what is not in that design: there is no read-check-write sequence. The naive implementation — read the balance, check it covers the amount, then write the new balance — races with itself under concurrency; two simultaneous transfers can both pass the check against the same balance. Condition expressions move the check inside the write, where DynamoDB evaluates it atomically. Insufficient funds simply fails the transaction, balances untouched, and the ledger maps that to `FAILED_PRECONDITION`.

The same mechanism handles the retry case. A repeated `transfer_id` fails the first condition, and the ledger returns `DUPLICATE` — a successful answer, not an error — while a SHA-256 fingerprint detects the nastier case of the same id carrying a different payload, which is rejected as `ALREADY_EXISTS`.

## Money as integers, balances read consistently

Amounts are stored as integer minor units in DynamoDB, exactly as they travel in the protobuf contract. No floats, no rounding drift, no `0.1 + 0.2` surprises in someone's balance. Balance reads use `ConsistentRead=True`, because a balance that lags behind a just-committed transfer is the kind of "eventual" that generates support tickets.

## Why this shape

It would have been simpler to keep balances in a relational database and lean on SQL transactions — my [pix-django-lab](/articles/pix-django-lab-2-idempotency-in-django/) does exactly that, with Django and `select_for_update` on PostgreSQL. But the DynamoDB version proves the point in a harsher environment: even in a key-value store, conditional transactional writes are enough to enforce double-entry invariants, provided the transfer record, the debit and the credit are one atomic unit.

That is the core of the whole lab, really. Everything else — the Redis edge, the gRPC contract, the deadlines — exists to protect this one transaction and to make it safe to ask for it more than once.

*Next, and last: what this lab deliberately does not do, and the road to production.*
