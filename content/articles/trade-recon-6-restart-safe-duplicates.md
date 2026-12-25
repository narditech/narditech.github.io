---
title: "trade-recon, part 6: restart-safe duplicates, and the redelivery that is not a copy"
slug: trade-recon-6-restart-safe-duplicates
date: 2026-12-25
summary: "An in-memory DUPLICATE check cannot survive a process restart. Pull request #5 moves that check into UNIQUE (source, trade_ref) and keeps conflicting redeliveries visible."
series: trade-recon
part: 6
repo: https://github.com/narditech/trade-recon
---
# Restart-safe duplicates, and the redelivery that is not a copy

[Part 5](/articles/trade-recon-5-aws-infrastructure/) closed the [trade-recon](https://github.com/narditech/trade-recon) series. A comment on [part 2](/articles/trade-recon-2-architecture/) still needed a follow-up. Dishant Sharma pointed out that an in-memory `DUPLICATE` check cannot survive a process restart, so a redelivered trade after a restart would be missed unless the database enforces the duplicate. This part walks through that gap and what [pull request #5](https://github.com/narditech/trade-recon/pull/5) changed in response. The merge commit is `737a8a9`.

## What the reader pointed out

Part 2 described at-least-once Kafka delivery: auto-commit is off, and the offset is committed only after the message has been handled. If the process dies between handling and committing, the message is delivered again. The article said that a redelivered trade should show up as `DUPLICATE`, and that this needs a durable store. With the in-memory repository, a restart also cleared the trades already ingested.

That is the gap. The matcher can flag a repeated `trade_ref` only while both copies are still in the same process. After a restart the first copy is gone, the redelivered trade looks new, and reconciliation can treat it as a fresh booking. A lost duplicate is the failure mode a control process must not have: nobody goes looking for a trade they do not know was ingested twice.

## Storage behind a port, with SQL as an adapter

Pull request #5 puts trade ingestion behind a `TradeRepository` port. The matching engine still takes an iterable of `Trade` objects and has no database driver. Dedup lives in the store, so a SQL `UNIQUE` constraint can survive a restart, while the in-memory adapter remains the default.

```python
class TradeRepository(Protocol):
    def add(self, trade: Trade, offset: KafkaOffset | None = None) -> IngestStatus: ...
    def get(self, source: Source, trade_ref: str) -> Trade | None: ...
    def by_trade_date(self, trade_date: date) -> list[Trade]: ...
    def duplicates_by_trade_date(self, trade_date: date) -> list[Trade]: ...
    def already_consumed(self, at: KafkaOffset) -> bool: ...
```

(`src/recon/store.py`)

`DATABASE_URL` selects the adapter. Unset, the process uses the in-memory store. `sqlite:///` opens a SQLite file, which is the local and CI durability path. `postgresql://` opens PostgreSQL.

```python
def service_from_env() -> ReconService:
    """In-memory by default. ``DATABASE_URL`` selects the SQL adapter."""
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        return ReconService()
    from .sql_store import SqlTradeRepository

    return ReconService(repo=SqlTradeRepository.from_url(url))
```

(`src/recon/service.py`)

The in-memory adapter now applies the same uniqueness rule as SQL: `(source, trade_ref)`. A booking and a confirmation may share a reference. That is the normal match. The same side sending the same reference twice is a duplicate. The in-memory store still loses that set on restart. Restart-safe `DUPLICATE` detection is the database constraint.

## The unique constraints

Restart-safe detection is two unique constraints, in both the PostgreSQL migration and the SQLite schema:

```sql
UNIQUE (source, trade_ref)                              -- ingested trades
UNIQUE (topic, partition, "offset", payload_sha256)     -- Kafka consumer idempotency
```

(`migrations/001_schema.sql` and `sql/sqlite_schema.sql`)

When an insert into `trades` hits `UNIQUE (source, trade_ref)`, the SQL adapter catches the unique violation and classifies it as `DUPLICATE`. PostgreSQL reports SQLSTATE `23505`. SQLite raises `IntegrityError` whose message contains `UNIQUE`. Other integrity failures, such as a `CHECK` constraint, are re-raised.

```python
def is_unique_violation(exc: BaseException) -> bool:
    """True for SQLite UNIQUE failures and PostgreSQL SQLSTATE 23505."""
    sqlstate = getattr(exc, "sqlstate", None) or getattr(exc, "pgcode", None)
    if sqlstate == "23505":
        return True
    if isinstance(exc, sqlite3.IntegrityError):
        message = str(exc).upper()
        return "UNIQUE" in message
    cause = getattr(exc, "__cause__", None)
    if cause is not None and cause is not exc:
        return is_unique_violation(cause)
    return False
```

(`src/recon/sql_store.py`)

The original row stays in `trades`, so matching cannot double-count it. The extra copy is inserted into `trade_duplicates`. After a restart, `run()` still loads those duplicate rows and appends a `DUPLICATE` result for each one.

The second constraint covers Kafka records. `handle_record` skips a record when the same bytes at the same `(topic, partition, offset)` were already stored, so a redelivered Kafka record is ignored even if the process died after handling and before the offset commit. In pull request #5 the trade and its offset were two separate writes, and a crash exactly between them turned the redelivery into a `DUPLICATE`. [Pull request #6](https://github.com/narditech/trade-recon/pull/6) stores both in one transaction. It also serializes the database connection that the API's worker threads share: without that, simultaneous requests on SQLite could lose a trade the API had already answered `ACCEPTED`. The async consumer loop itself is still not covered by a broker integration test.

**Update, December 25, 2026:** when this article was published, the key was only `(topic, partition, "offset")`, and that was not enough. Offsets are unique inside one cluster. A new or recreated cluster starts again at 0, so against a database that remembered the old one, the first new trades would have been taken for redeliveries and skipped, with no error and nothing in the dead-letter topic. [Pull request #7](https://github.com/narditech/trade-recon/pull/7) adds a SHA-256 of the record to the key. Same position and same bytes is a redelivery; same position and other bytes is a new trade.

## When the redelivery is not a copy

`UNIQUE (source, trade_ref)` rejects the second insert even when the incoming payload is not a byte-for-byte copy. The same `(source, trade_ref)` can arrive again with a different price, quantity or other terms. Silently dropping that second payload would hide a real discrepancy: the stored booking would still look like the first version, and nobody would see that a later message disagreed.

Pull request #5 keeps the original row in `trades` and stores the incoming conflicting copy in `trade_duplicates`. It then compares the two records field by field:

```python
return {
    name: f"stored={shown_stored} incoming={shown_incoming}"
    for name, (left, right, shown_stored, shown_incoming) in pairs.items()
    if left != right
}
```

(`src/recon/matching.py`, `field_discrepancies`)

The compared fields are ISIN, side, quantity, price, currency, counterparty, trade date, settlement date and `executed_at`. A test feeds the matcher two internal copies of the same reference, the second with price `190.00`, and asserts:

```python
assert duplicate.details["price"] == "stored=189.25 incoming=190"
```

(`tests/test_matching.py`)

The same field-level diff is written in three places:

- the `DUPLICATE` break details, after `run()` appends the stored duplicate rows
- the `POST /trades` response, which returns `"status": "DUPLICATE"` and a `details` object
- the `trade.duplicate` audit event, whose payload includes `stored`, `incoming` and `discrepancies`

An API test posts a booking at price `189.25` and quantity `100`, then posts the same reference with price `191.10` and quantity `80`. The second response is still HTTP 202, with:

```python
assert payload["details"]["price"] == "stored=189.25 incoming=191.1"
assert payload["details"]["quantity"] == "stored=100 incoming=80"
```

(`tests/test_store.py`)

The original booking is left unchanged. A conflicting redelivery after a SQLite or PostgreSQL restart is covered by the same assertions: the stored price and quantity stay as first ingested, the extra copy is in `trade_duplicates`, and the `DUPLICATE` details still show `stored=… incoming=…`.

If the conflicting copy carries a different `trade_date`, `duplicates_by_trade_date` still surfaces it on the original day's reconciliation, by joining `trade_duplicates` to `trades` on `(source, trade_ref)`. The discrepancy stays attached to the booking that was kept.

## What the tests cover

CI starts PostgreSQL 16 and runs the suite against SQLite files and that server. On the pull request, `pytest` printed:

```
Required test coverage of 90% reached. Total coverage: 98.62%
62 passed
```

The new store tests cover:

- a duplicate that survives a process restart, on SQLite and on PostgreSQL
- the same `trade_ref` from the other source still matching after a restart
- 8-thread concurrent inserts of the same trade, of which one is `ACCEPTED` and seven are `DUPLICATE`
- a conflicting redelivery after a restart, with the field-level diff in the recon details and the `trade.duplicate` audit event
- Kafka offset idempotency across a restart

Coverage is still a floor, not a proof. The 90% gate stops the suite from sliding back. The tests above are what pin the restart and conflict behaviour.

## Honest limits

Two limits remain, and the pull request states them.

The audit log and the last reconciliation payload remain in memory. After a restart, trades and duplicate classifications survive in SQL. The summary does not. Re-run `POST /recon/{date}` to rebuild it. `GET /audit/verify` starts a new chain.

Kafka offset idempotency is stored, and `handle_record` is unit-tested. The async consumer loop is still marked `# pragma: no cover` and is still not covered by a broker integration test.

## What changed, in short

| Reader feedback | Change in PR #5 |
|---|---|
| An in-memory `DUPLICATE` check cannot survive a process restart (Dishant Sharma, on part 2) | `TradeRepository` with a SQL adapter; `UNIQUE (source, trade_ref)` classifies a unique violation as `DUPLICATE` |
| A redelivery can reuse `(source, trade_ref)` with a different price, quantity or other terms | Original row kept in `trades`; incoming copy stored in `trade_duplicates`; field-level `stored=… incoming=…` in recon details, the API response and the `trade.duplicate` audit event |

Thank you to Dishant Sharma. A review that finds the restart window made the repository better.

Pull request: [github.com/narditech/trade-recon/pull/5](https://github.com/narditech/trade-recon/pull/5)

The code is MIT-licensed at [github.com/narditech/trade-recon](https://github.com/narditech/trade-recon).
