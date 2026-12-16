---
title: "trade-recon, part 2: a core that does not know about FastAPI or Kafka"
slug: trade-recon-2-architecture
date: 2026-12-21
summary: "This part is about how the code is arranged so that those rules stay easy to read, test and change."
series: trade-recon
part: 2
repo: https://github.com/narditech/trade-recon
---
# A core that does not know about FastAPI or Kafka

[Part 1](/articles/trade-recon-1-the-business-problem/) described what trade-recon has to catch: seven outcomes, one per trade, with exact decimal arithmetic. This part is about how the code is arranged so that those rules stay easy to read, test and change.

## The shape

```
 trades.internal ─┐                      ┌─► POST /recon/{date} ─► summary
                  ├─► consumer ─► store ─┤
 trades.external ─┘     │                └─► GET  /recon/{date}/breaks
                        └─► trades.dlq (invalid messages)
                                            GET  /audit/verify  (hash chain check)
```

(from the repository README)

The package `src/recon` has six modules. Three of them are the domain, and three are the layers around it:

| Layer | Module | Depends on |
|---|---|---|
| Domain | `models.py` | Pydantic |
| Domain | `matching.py` | standard library, `models` |
| Domain | `audit.py` | standard library only |
| Application | `service.py` | domain |
| Adapter | `api.py` | FastAPI, service |
| Adapter | `consumer.py` | aiokafka (imported inside `run`), service |

Nothing in the domain imports FastAPI, aiokafka or a database driver. The matching engine takes an iterable of `Trade` objects and returns a list of `ReconResult` objects. That is its whole contract.

## Why keep the domain pure

Three practical reasons.

**Speed of tests.** The full suite of 30 tests runs in well under a second on a laptop because almost none of it touches a network or a disk. When the feedback loop is that short, people actually run the tests before pushing.

**Readability of the rules.** Someone from an operations team can read `compare()` and see the order of checks and the tolerance logic without reading a single line about HTTP status codes or Kafka offsets.

**Replaceable edges.** HTTP and Kafka are delivery mechanisms. If tomorrow trades arrive as a nightly file, a third adapter can call the same service without touching the matching logic.

## Storage behind a Protocol

The service does not know how trades or audit entries are stored. It depends on two structural types:

```python
class TradeRepository(Protocol):
    def add(self, trade: Trade) -> None: ...
    def by_trade_date(self, trade_date: date) -> list[Trade]: ...
```

(`src/recon/service.py`)

```python
class AuditStore(Protocol):
    def append(self, entry: AuditEntry) -> None: ...
    def entries(self) -> list[AuditEntry]: ...
```

(`src/recon/audit.py`)

Both ship with in-memory implementations, and `ReconService` uses them by default:

```python
class ReconService:
    def __init__(
        self,
        repo: TradeRepository | None = None,
        audit: AuditLog | None = None,
        tolerances: Tolerances | None = None,
    ) -> None:
        self.repo = repo or InMemoryTradeRepository()
        self.audit = audit or AuditLog()
        self.tolerances = tolerances or Tolerances()
```

`typing.Protocol` gives structural typing: any class with matching methods satisfies the contract, with no inheritance required.

To be clear about the current state: the repository contains a PostgreSQL schema (`migrations/001_schema.sql`) with `NUMERIC` columns for prices and quantities and an append-only `audit_log` table, but there is no Postgres implementation of these Protocols yet. Today the API and the consumer each hold their state in memory. Adding a `PostgresTradeRepository` and a `PostgresAuditStore` is the next step, and the Protocols are what make it an addition rather than a rewrite.

## The HTTP adapter

`api.py` builds the FastAPI app through a factory so tests can inject a fresh service:

```python
def create_app(service: ReconService | None = None) -> FastAPI:
    svc = service or ReconService()
    app = FastAPI(title="trade-recon", version="0.1.0")
    ...
    @app.post("/trades", status_code=202)
    def ingest(trade: Trade) -> dict[str, str]:
        svc.ingest(trade)
        return {"accepted": trade.trade_ref}
```

Because the request body is the `Trade` model itself, every validation rule from the domain (no floats, timezone-aware timestamps, ISIN format, settlement after trade date) is enforced at the HTTP edge for free, and violations come back as 422. Asking for breaks before running the reconciliation for that date returns 404.

## The Kafka adapter

The consumer reads `trades.internal` and `trades.external`. Its core is a small, synchronous function:

```python
def handle_message(service: ReconService, raw: bytes) -> tuple[bool, str | None]:
    """Process one message. Returns (ok, error). Pure function, easy to test."""
    try:
        trade = Trade.model_validate_json(raw)
    except ValidationError as exc:
        return False, exc.json()
    service.ingest(trade)
    return True, None
```

The async loop around it is short:

```python
consumer = AIOKafkaConsumer(
    *TOPICS,
    bootstrap_servers=servers,
    group_id="trade-recon",
    enable_auto_commit=False,
    auto_offset_reset="earliest",
)
...
async for msg in consumer:
    ok, error = handle_message(service, msg.value)
    if not ok:
        dead_letter = {"topic": msg.topic, "raw": msg.value.decode(errors="replace"), "error": error}
        await producer.send_and_wait(DLQ, json.dumps(dead_letter).encode())
    await consumer.commit()
```

(`src/recon/consumer.py`, abbreviated)

Two decisions are visible here.

**At-least-once delivery.** Auto-commit is off, and the offset is committed only after the message has been handled (ingested, or written to the dead-letter topic). If the process dies between handling and committing, the message is delivered again. That is the safe failure mode for a reconciliation: a redelivered trade shows up as `DUPLICATE`, which is visible, while a lost trade would be invisible.

**Dead-letter instead of crash.** A malformed message is not retried forever. It is published to `trades.dlq` with the original bytes and the Pydantic error, and the consumer moves on. One bad record never blocks the partition, and someone can inspect and replay it.

The dead-letter step is not wrapped in a retry: if publishing to the DLQ fails, the exception stops the loop before the commit, so the message is read again after a restart.

## What is tested and what is not

`handle_message` is covered by two tests (valid and invalid message), and the API by end-to-end tests with FastAPI's `TestClient`. The async loop itself is marked `# pragma: no cover` because it needs a running broker; the repository's Docker Compose file starts Redpanda for manual runs, and `scripts/produce_sample.py` publishes a deliberately messy trading day including one message destined for the DLQ.

## Takeaways

- Keep the business rules in modules with no I/O. Everything else is an adapter.
- Put storage behind a Protocol even when the only implementation is in memory; it documents the contract and makes the real adapter a drop-in.
- For a control process, prefer failure modes you can see (duplicates, dead letters) over ones you cannot (silent loss).

In part 3: the matching engine itself, and the trade-off behind its two-pass design.
