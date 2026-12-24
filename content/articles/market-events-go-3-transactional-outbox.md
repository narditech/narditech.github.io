---
title: "market-events-go, part 3: the transactional outbox and the price of not losing events"
slug: market-events-go-3-transactional-outbox
date: 2026-12-18
summary: "There is no transaction that spans PostgreSQL and S3."
series: market-events-go
part: 3
repo: https://github.com/narditech/market-events-go
---
# The transactional outbox and the price of not losing events

Every accepted event in [market-events-go](https://github.com/narditech/market-events-go) has to end up in two places: PostgreSQL, where the audit trail and positions live, and an S3 archive that a Lambda summarizes. This part is about the decision that shapes how those two writes relate, and about what that decision costs.

## The dual-write problem

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahm3)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahm3)}
</style><svg viewBox="0 0 760 300" role="img" aria-label="Transactional outbox: consumer commits event, position and outbox row together, relay publishes to S3"><defs><marker id="ahm3" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="140" height="80" rx="10"/><text class="t" x="80" y="142">Consumer</text><text class="s" x="80" y="162">accepts event</text><rect class="box" x="210" y="95" width="190" height="110" rx="10"/><text class="t" x="305" y="127">PostgreSQL tx</text><text class="s" x="305" y="147">event + position</text><text class="s" x="305" y="164">+ outbox row</text><rect class="box" x="460" y="110" width="120" height="80" rx="10"/><text class="t" x="520" y="142">Relay</text><text class="s" x="520" y="162">publishes</text><text class="s" x="520" y="179">pending rows</text><rect class="box" x="630" y="110" width="120" height="80" rx="10"/><text class="t" x="690" y="142">S3 archive</text><text class="s" x="690" y="162">JSONL batches</text><path class="arr" d="M150 150 H205"/><path class="arr" d="M400 150 H455"/><path class="arr" d="M580 150 H625"/><text class="s" x="380" y="245">No dual write: the database commits first, the relay delivers at least once</text>
</svg><figcaption>The transactional outbox: one commit in PostgreSQL, then a relay that cannot lose the event.</figcaption></figure>

The obvious implementation is to commit the database transaction and then upload to S3, inside the message handler:

1. Commit the event and the new position in PostgreSQL.
2. Upload the event to S3.
3. Commit the Kafka offset.

Consider the failures:

- **Step 2 fails after step 1 succeeded.** The database has the event, the archive does not. If the handler returns an error, the message is redelivered, but the database now rejects it as a duplicate, so the upload never happens. If the handler swallows the error, the event is simply missing from the archive.
- **Reverse the order** (upload first, then commit). Now a failed commit leaves an archived event that the database never accepted.

There is no transaction that spans PostgreSQL and S3. Any design that writes to both in the same step has a window in which one succeeded and the other did not.

## The outbox

The fix is to turn the second write into a row in the first system. In `Store.Record`, after the audit row and the position change, the archive line is inserted into an `archive_outbox` table, in the same transaction:

```go
line := archive.Line{
	Event:       e,
	Position:    view,
	ProcessedAt: time.Now().UTC(),
}
linePayload, err := json.Marshal(line)
if err != nil {
	return Result{}, fmt.Errorf("marshal archive line: %w", err)
}
if _, err := tx.Exec(ctx, `
	INSERT INTO archive_outbox (event_id, payload)
	VALUES ($1, $2::jsonb)
`, e.ID, linePayload); err != nil {
	return Result{}, fmt.Errorf("insert archive outbox: %w", err)
}
if err := tx.Commit(ctx); err != nil {
	return Result{}, fmt.Errorf("commit event: %w", err)
}
```

(`internal/store/store.go`)

Now "the event was accepted" and "the event must be archived" are the same fact, committed atomically. The archive line also carries the position after the change, so the archive is self-describing.

Deliveries are tracked in a second table rather than by updating the outbox row:

```sql
CREATE TABLE archive_outbox (
    id         BIGSERIAL PRIMARY KEY,
    event_id   TEXT NOT NULL UNIQUE,
    payload    JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE archive_deliveries (
    outbox_id    BIGINT PRIMARY KEY REFERENCES archive_outbox (id),
    object_key   TEXT NOT NULL,
    delivered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

That keeps both tables append-only and records which S3 object each event went to.

## The relay

A flusher, running as its own goroutine in the consumer process, moves rows from the outbox to S3:

```go
func (f *Flusher) flushDay(ctx context.Context, day string, batch []Pending) error {
	...
	key := fmt.Sprintf("archives/%04d/%02d/%02d/outbox-%d-%d.jsonl",
		stamp.Year(), stamp.Month(), stamp.Day(), batch[0].ID, batch[len(batch)-1].ID)
	if err := f.Upload.Upload(ctx, key, body); err != nil {
		return err
	}
	if err := f.Store.MarkDelivered(ctx, ids, key); err != nil {
		return err
	}
	...
}
```

(`internal/archive/flusher.go`)

Pending rows are the ones without a delivery record, read oldest first:

```sql
SELECT o.id, o.event_id, o.payload, o.created_at
FROM archive_outbox o
LEFT JOIN archive_deliveries d ON d.outbox_id = o.id
WHERE d.outbox_id IS NULL
ORDER BY o.id
LIMIT $1
```

**Update:** since [pull request #3](https://github.com/narditech/market-events-go/pull/3), the relay also claims the rows it reads, so the query in the repository is longer than this one. "Several relays" below explains the claim.

If the upload fails, the function returns before `MarkDelivered`, the rows remain pending and the next tick tries again. `MarkDelivered` uses `ON CONFLICT (outbox_id) DO NOTHING`, so recording the same delivery twice is harmless. A unit test pins the most important property:

```go
func TestFlushUploadErrorDoesNotMarkDelivered(t *testing.T) {
	...
	upload := &memUpload{err: errors.New("localstack down")}
	f := &Flusher{Store: store, Upload: upload, BatchSize: 10, Log: discardLog()}
	if err := f.Flush(context.Background()); err == nil {
		t.Fatal("expected upload error")
	}
	if len(store.marked) != 0 {
		t.Fatalf("marked = %#v", store.marked)
	}
	...
}
```

And the integration test (part 4) runs the full path against real PostgreSQL: after a flush, the pending count is zero, every event appears exactly once in the uploaded object, and a second flush writes nothing.

## The Kafka side

The outbox handles the database-to-S3 gap. The Kafka-to-database gap is handled by ordering and idempotency: the offset is committed only after the transaction commits, and a redelivered message is rejected by the unique `event_id` (part 1). Together that gives each accepted event exactly one effect in PostgreSQL, even though both Kafka and S3 deliveries are at-least-once.

## What it costs

I think a design is only explained once its costs are, so here they are.

**Latency.** The archive is eventually consistent. With the default `BATCH_INTERVAL` of 5 seconds, an accepted event reaches S3 within roughly one interval, or later if S3 is unavailable or more than `BATCH_SIZE` rows are waiting.

**At-least-once into S3.** The order is upload, then mark. If the process dies after the upload and before the delivery record, those rows are still pending and will be uploaded again. When the retried batch contains exactly the same rows, the object key is the same (it is built from the first and last outbox ids) and S3 simply overwrites the object. When more rows have arrived in the meantime, the retried batch is larger, the key changes, and the same events now exist in two objects. The first version of the summary Lambda counted those events twice. Since [pull request #3](https://github.com/narditech/market-events-go/pull/3), the daily summary counts each event id once. Anything else that consumes the archive should also deduplicate by `event.id`, which every line carries.

**More moving parts.** Three extra tables, a relay to run and monitor (there are counters for archive batches, archived events and archive errors), and outbox rows that grow forever in this lab. A production version would need retention for delivered rows.

**Several relays.** The first version of `Pending` did not lock rows, so with several consumer replicas two flushers could pick the same ones. Pull request #3 added a claim. `SELECT ... FOR UPDATE SKIP LOCKED` picks the rows, a second statement writes a 30-second lease for them in `archive_claims`, and the transaction commits before the upload, so no database lock waits on the network. The second statement checks deliveries and live leases again, because the first one can read a snapshot taken just before another flusher committed. A failed upload releases the claim. The cost is that a crashed flusher holds its rows until the lease expires, and an upload slower than the lease can be repeated by another flusher.

## Alternatives, and why the outbox fits here

- **Upload inside the handler, with retries.** Shrinks the failure window but never closes it.
- **Change data capture** (for example Debezium reading the PostgreSQL write-ahead log into Kafka, then a sink to S3). Robust and common at scale, but it adds a Kafka Connect cluster to a lab whose point is the pattern itself.
- **Archive straight from Kafka** with a separate consumer group. Simple, but the archive would contain events the database rejected (duplicates, invalid ones), and the lines could not include the resulting position.

The outbox keeps the archive faithful to what the database accepted, with the position attached, using nothing but the database that is already there.

In part 4: how this is tested against real PostgreSQL, Kafka and LocalStack.
