---
title: "market-events-go, part 2: one transaction, three goroutines, one Lambda"
slug: market-events-go-2-architecture
date: 2026-12-17
summary: "This part follows one event through the whole market-events-go pipeline."
series: market-events-go
part: 2
repo: https://github.com/narditech/market-events-go
---
# One transaction, three goroutines, one Lambda

[Part 1](/articles/market-events-go-1-duplicates-and-positions/) covered the rules: an event id as idempotency key, average-cost positions and rounding to the storage scale. This part follows one event through the whole [market-events-go](https://github.com/narditech/market-events-go) pipeline.

```mermaid
flowchart TB
  Producer["Producer<br/>fictional events"]
  Kafka["Kafka KRaft<br/>topic market.events"]
  Consumer["Consumer<br/>validate, dedup, positions"]
  Postgres["PostgreSQL<br/>audit trail and outbox"]
  S3["S3 archive<br/>JSONL batches"]
  Lambda["Summary Lambda"]

  Producer --> Kafka --> Consumer
  Consumer --> Postgres
  Consumer --> S3
  S3 -->|"ObjectCreated archives/*.jsonl"| Lambda
  Lambda -->|"summaries/daily/YYYY-MM-DD.json"| S3
```

(from the README)

## Layout

```text
cmd/producer          simulated events
cmd/consumer          validate, positions, audit, archive
cmd/migrate           apply SQL migrations
cmd/summary-lambda    daily summary from an archive object
internal/event        event shape and validation
internal/position     average-cost position changes
internal/store        PostgreSQL audit, ledger, and outbox
internal/archive      JSONL batches and S3 upload
internal/summary      Lambda aggregation
internal/dbschema     embedded migrations
```

Four binaries, and everything they share lives under `internal/`, so it cannot be imported by other modules. The pure packages (`event`, `position`, `summary`'s aggregation) have no I/O and are where most of the unit tests live.

## Step 1: the producer

`cmd/producer` uses a seeded simulator (`internal/sim`) to generate ticks, fills and adjustments. The seed is logged at startup, so a run can be repeated. Each event is published with the instrument as the record key:

```go
if err := writer.WriteMessages(ctx, kafka.Message{
	Key:   []byte(e.Instrument),
	Value: body,
	Time:  e.OccurredAt,
}); err != nil {
```

(`internal/publish/publish.go`)

With the hash balancer, the same key always goes to the same partition, so events for one instrument stay in order. In the lab the topic is created with a single partition, which keeps ordering trivial; the keying is what would preserve per-instrument order if partitions were added. `PRODUCE_DUPLICATES=true` republishes every fifth event id, so you can watch the consumer ignore duplicates in its logs.

## Step 2: the consumer transaction

For each message, the handler decodes and validates the event, then calls `Store.Record`. That function opens one PostgreSQL transaction and does everything in it:

1. Insert into `audit_trail` with `ON CONFLICT (event_id) DO NOTHING`. If nothing was inserted, return "duplicate" and stop.
2. For a tick, insert into `price_ticks`. For a fill or update, lock the row in `positions` with `SELECT ... FOR UPDATE`, compute the next position, update it and append a row to `position_ledger`.
3. Build the archive line (the event plus the resulting position) and insert it into `archive_outbox`.
4. Commit.

```go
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

Either all of those rows exist or none do. Part 3 explains why the S3 upload is deliberately not in this list.

## Step 3: committing the offset

The consume loop is small and strict:

```go
for {
	msg, err := l.Reader.FetchMessage(ctx)
	...
	if err := l.Handle(ctx, msg); err != nil {
		...
		return err
	}
	if err := l.Reader.CommitMessages(ctx, msg); err != nil {
		...
	}
}
```

(`internal/consume/loop.go`, abbreviated)

`FetchMessage` (not `ReadMessage`) is used so the offset is not committed automatically, and the reader is configured with `CommitInterval: 0`, so commits are synchronous. A database error returns from the loop without committing; the process exits, and on restart the message is read again. Invalid messages return `nil` from the handler, so their offset is committed and they are skipped. The README is explicit about the trade-off: one loop processes one message at a time.

## Step 4: three goroutines, one lifetime

The consumer binary runs three things concurrently:

```go
group, ctx := errgroup.WithContext(ctx)
group.Go(func() error { return httpserver.Run(ctx, addr, log) })
group.Go(func() error { return flusher.Run(ctx) })
group.Go(func() error {
	loop := &consume.Loop{
		Reader: reader,
		Handle: consume.NewHandler(st, log),
		Log:    log,
	}
	return loop.Run(ctx)
})
return group.Wait()
```

(`cmd/consumer/main.go`)

`errgroup.WithContext` ties their lifetimes together: if any goroutine returns an error, the shared context is cancelled and the others stop. The root context comes from `signal.NotifyContext` on SIGINT and SIGTERM, so a container stop is a clean shutdown. On cancellation the flusher runs one final flush with a fresh 15-second timeout, so pending outbox rows get a last chance to reach S3.

The HTTP server exposes `/metrics` (Prometheus) and `/healthz`, with read, write and idle timeouts set explicitly.

## Step 5: from outbox to S3 to Lambda

Every `BATCH_INTERVAL` (5 seconds by default) the flusher reads up to `BATCH_SIZE` pending rows (50 by default), oldest first, groups them by UTC day and uploads one newline-delimited JSON object per day:

```go
key := fmt.Sprintf("archives/%04d/%02d/%02d/outbox-%d-%d.jsonl",
	stamp.Year(), stamp.Month(), stamp.Day(), batch[0].ID, batch[len(batch)-1].ID)
if err := f.Upload.Upload(ctx, key, body); err != nil {
	return err
}
if err := f.Store.MarkDelivered(ctx, ids, key); err != nil {
	return err
}
```

(`internal/archive/flusher.go`)

The object key encodes the date and the outbox id range, which makes objects easy to find and to trace back to rows.

An S3 notification on `archives/*.jsonl` invokes `cmd/summary-lambda`. The handler reads the object, writes a summary part per archive object and UTC day under `summaries/parts/YYYY-MM-DD/`, and rebuilds `summaries/daily/YYYY-MM-DD.json` from all parts of that day. Summaries are written under a different prefix and with a `.json` suffix, so they never trigger the Lambda again.

## Operational basics

- **Migrations** are embedded in the binary (`//go:embed migrations/*.sql`) and applied by golang-migrate when the consumer starts; `cmd/migrate` applies them on its own.
- **Logs** are JSON via `log/slog`, with partition and offset on the warnings for skipped messages (and the event id when it could be decoded).
- **Metrics** count produced events, consumed events by type and result (`accepted`, `duplicate`, `invalid`, `error`), processing time, archive batches and archive errors.
- **Configuration** is read from the environment only, with defaults that match Docker Compose.

## Known limits

The README lists them, and I agree with every one: a single-message loop, no authentication on the metrics port, a daily summary that overlapping Lambda runs can overwrite (the per-object parts remain the record), and counters that are per process.

In part 3: the transactional outbox, and the trade-off it buys.
