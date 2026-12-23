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

It would have been simpler to keep balances in a relational database and lean on SQL transactions — and the roadmap even includes a Django plus `select_for_update` variant on Aurora MySQL for comparison. But the DynamoDB version proves the point in a harsher environment: even in a key-value store, conditional transactional writes are enough to enforce double-entry invariants, provided the transfer record, the debit and the credit are one atomic unit.

That is the core of the whole lab, really. Everything else — the Redis edge, the gRPC contract, the deadlines — exists to protect this one transaction and to make it safe to ask for it more than once.

*Next, and last: what this lab deliberately does not do, and the road to production.*
