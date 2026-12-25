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

[Part 1](/articles/trade-recon-1-the-business-problem/) described what trade-recon has to catch: eight outcomes, one per trade, with exact decimal arithmetic. This part is about how the code is arranged so that those rules stay easy to read, test and change.

## The shape

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#aht2)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#aht2)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="trade-recon architecture: Kafka and HTTP adapters around a pure matching core with storage behind a Protocol"><defs><marker id="aht2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="30" width="170" height="80" rx="10"/><text class="t" x="95" y="62">Kafka topics</text><text class="s" x="95" y="82">trades.internal</text><text class="s" x="95" y="99">trades.external</text><rect class="box" x="10" y="190" width="170" height="80" rx="10"/><text class="t" x="95" y="222">HTTP API</text><text class="s" x="95" y="242">POST /recon/{date}</text><text class="s" x="95" y="259">GET breaks</text><rect class="box" x="250" y="110" width="150" height="80" rx="10"/><text class="t" x="325" y="142">Adapters</text><text class="s" x="325" y="162">consumer + FastAPI</text><text class="s" x="325" y="179">translate only</text><rect class="box" x="460" y="110" width="150" height="80" rx="10"/><text class="t" x="535" y="142">Pure core</text><text class="s" x="535" y="162">matching rules</text><text class="s" x="535" y="179">exact decimals</text><rect class="box" x="640" y="110" width="110" height="80" rx="10"/><text class="t" x="695" y="142">Store</text><text class="s" x="695" y="162">Protocol</text><text class="s" x="695" y="179">PostgreSQL</text><path class="arr" d="M180 80 V135 H245"/><path class="arr" d="M180 225 V175 H245"/><path class="arr" d="M400 150 H455"/><path class="arr" d="M610 150 H635"/><text class="s" x="380" y="245">The core knows nothing about FastAPI or Kafka</text>
</svg><figcaption>Hexagonal shape: adapters translate, the pure core decides, storage hides behind a Protocol.</figcaption></figure>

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

**Speed of tests.** The full suite runs in well under a second on a laptop because almost none of it touches a network or a disk. When the feedback loop is that short, people actually run the tests before pushing.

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

When this article was written, there was no SQL implementation of these Protocols, and the API and the consumer each held their state in memory. The trade side now has one: `SqlTradeRepository` stores trades in SQLite or PostgreSQL when `DATABASE_URL` is set, and the matching engine did not change. The audit log is still in memory. The schema has an append-only `audit_log` table for it (`migrations/001_schema.sql`), but nothing writes to that table yet.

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

**At-least-once delivery.** Auto-commit is off, and the offset is committed only after the message has been handled (ingested, or written to the dead-letter topic). If the process dies between handling and committing, the message is delivered again. That is the safe failure mode for a reconciliation: a redelivered trade shows up as `DUPLICATE`, which is visible, while a lost trade would be invisible. This needs a durable store, though. With the in-memory repository, a restart also clears the trades already ingested, so the full guarantee needs the SQL adapter from [part 6](/articles/trade-recon-6-restart-safe-duplicates/).

**Dead-letter instead of crash.** A malformed message is not retried forever. It is published to `trades.dlq` with the original bytes and the Pydantic error, and the consumer moves on. One bad record never blocks the partition, and someone can inspect and replay it.

The dead-letter step is not wrapped in a retry: if publishing to the DLQ fails, the exception stops the loop before the commit, so the message is read again after a restart.

## What is tested and what is not

`handle_message` is covered by two tests (valid and invalid message), and the API by end-to-end tests with FastAPI's `TestClient`. The async loop itself is marked `# pragma: no cover` because it needs a running broker; the repository's Docker Compose file starts Redpanda for manual runs, and `scripts/produce_sample.py` publishes a deliberately messy trading day including one message destined for the DLQ.

## Takeaways

- Keep the business rules in modules with no I/O. Everything else is an adapter.
- Put storage behind a Protocol even when the only implementation is in memory; it documents the contract and makes the real adapter a drop-in.
- For a control process, prefer failure modes you can see (duplicates, dead letters) over ones you cannot (silent loss).

**Update:** Dishant Sharma pointed out that the in-memory `DUPLICATE` check described in this article cannot survive a process restart. A redelivered trade after a restart would be missed unless the database enforces the duplicate. [Pull request #5](https://github.com/narditech/trade-recon/pull/5) moved that check into `UNIQUE (source, trade_ref)`. [Part 6](/articles/trade-recon-6-restart-safe-duplicates/) describes the change.

In part 3: the matching engine itself, and the trade-off behind its two-pass design.
