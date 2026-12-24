---
title: "market-events-go, part 4: testing against real PostgreSQL, Kafka and S3"
slug: market-events-go-4-testing-with-real-containers
date: 2026-12-19
summary: "Fast unit tests for the pure logic, and integration tests against real infrastructure started by the test itself."
series: market-events-go
part: 4
repo: https://github.com/narditech/market-events-go
---
# Testing against real PostgreSQL, Kafka and S3

The correctness of [market-events-go](https://github.com/narditech/market-events-go) depends on details that only a real database can check: that `ON CONFLICT (event_id) DO NOTHING RETURNING` returns no row for a duplicate, that `SELECT ... FOR UPDATE` and the `NUMERIC(30, 8)` columns behave as the code assumes, and that offsets are committed only after the transaction. A mock would happily confirm whatever the code expects. So the test suite has two layers: fast unit tests for the pure logic, and integration tests against real infrastructure started by the test itself.

## Layer 1: table-driven unit tests

The pure packages (`event`, `position`, `archive`, `summary`, `sim`, `config`, and the consume handler with a fake recorder) are tested with Go's table-driven style. The position math is the best example:

```go
tests := []struct {
	name    string
	steps   []step
	wantQty string
	wantAvg string
	wantPnL string
}{
	{
		name:    "flip long to short",
		steps:   []step{{Buy, "10", "100"}, {Sell, "14", "110"}},
		wantQty: "-4", wantAvg: "110", wantPnL: "100",
	},
	{
		name:    "pnl uses the rounded average",
		steps:   []step{{Buy, "1", "1"}, {Buy, "2", "2"}, {Sell, "1", "2"}},
		wantQty: "2", wantAvg: "1.66666667", wantPnL: "0.33333333",
	},
	...
}
```

(`internal/position/position_test.go`)

There are 13 sequences covering opening, adding, reducing, closing and flipping in both directions, a seven-step worked example across a flip, and three cases that pin the rounding rules. Separate tests reject non-positive quantities and prices and invalid sides, and check that `Apply` does not mutate its receiver. Expectations are decimal strings, so the tests read like a spreadsheet an operations analyst could check.

Event validation has 34 cases: valid events of each type and one invalid case per rule (bad id, future timestamp, a tick with a book, a transfer with the wrong side, too many decimals and so on).

The consume handler is tested with a fake `Recorder`, covering invalid JSON, an invalid event, an accepted event, a duplicate and a store error. Only the last one must return an error, because only that one must leave the Kafka offset uncommitted.

The flusher is tested with an in-memory outbox and uploader: batches respect `BatchSize`, rows are grouped by UTC day into the expected object keys, and an upload error leaves every row pending.

## Layer 2: integration tests with testcontainers-go

`internal/integration/pipeline_test.go` starts the infrastructure once in `TestMain`:

```go
pg, err := postgres.Run(ctx,
	"postgres:16-alpine",
	postgres.WithDatabase("market"),
	postgres.WithUsername("nardi"),
	postgres.WithPassword("nardi"),
	postgres.BasicWaitStrategies(),
)
...
kafkaContainer, err := tckafka.Run(ctx,
	"confluentinc/confluent-local:7.5.0",
	tckafka.WithClusterID("nardi-tech-lab"),
)
...
if err := dbschema.Up(pgDSN); err != nil {
```

Containers are created and torn down by the test process, so the same command works on a laptop and in CI with nothing but Docker.

### The pipeline test

`TestConsumerPipeline` publishes eight messages to a real topic:

```go
return []published{
	{event: buy("fill-0001", "BOOK-NORTH", "NRD-ALPHA", "10", "100")},
	{event: buy("fill-0002", "BOOK-NORTH", "NRD-ALPHA", "10", "130")},
	{event: buy("fill-0001", "BOOK-NORTH", "NRD-ALPHA", "10", "100")},
	{event: sell("fill-0003", "BOOK-NORTH", "NRD-ALPHA", "5", "140")},
	{raw: []byte("{")},
	{event: event.Event{ID: "tick-0001", Type: event.TypePriceTick, ...}},
	{event: buy("fill-0004", "BOOK-SOUTH", "NRD-BETA", "4", "50")},
	{event: event.Event{ID: "adj-000001", Type: event.TypePositionUpdate, ..., Reason: event.ReasonCorrection}},
}
```

That is a repeated event id, a broken JSON payload, a tick, a second book and a correction, all in one run. It then runs the real `consume.Loop` with the real `store.Store` until six audit rows exist, stops it through context cancellation and checks the end state:

```go
assertCount(t, ctx, st.CountLedger, 5)
assertCount(t, ctx, st.CountPriceTicks, 1)
assertCount(t, ctx, st.CountPendingOutbox, 6)
assertPosition(t, ctx, st, "BOOK-NORTH", "NRD-ALPHA", "10", "115", "100")
assertPosition(t, ctx, st, "BOOK-SOUTH", "NRD-BETA", "4", "50", "0")
```

The expected numbers follow from part 1: 10 at 100 plus 10 at 130 averages 115, selling 5 at 140 realizes 125, and the correction (sell 5 at 110) realizes -25, leaving 10 at 115 with 100 of PnL. The duplicate `fill-0001` changed nothing, and the broken message was skipped without stopping the loop.

The same test then runs the outbox flusher with an in-memory uploader and checks that exactly one object with six lines was written, that `fill-0001` appears in it exactly once, that six deliveries were recorded and nothing is pending, and that a second flush writes nothing. That last assertion is the outbox's idempotency in one line.

### Migrations and S3

`TestMigrationIsIdempotent` applies the embedded migrations a second time and expects no error, because the consumer applies them at every start.

`TestArchiveUploadToLocalStack` starts LocalStack with S3, records a fill through the real store, flushes with the real `BucketUploader`, and verifies that nothing is pending and exactly one object exists under `archives/`. That exercises the AWS SDK client configuration (custom endpoint, path-style addressing, static credentials) that the consumer uses against LocalStack.

## CI

`.github/workflows/ci.yml` runs on every push to `main`, on pull requests and on manual dispatch, with read-only permissions by default:

| Job | What it runs |
|---|---|
| go vet, lint, test | `go vet ./...`, golangci-lint v1.61.0, `go test -race -count=1 -timeout 25m ./...` |
| terraform | `terraform fmt -check -recursive`, `init -backend=false`, `validate` |
| gosec | static security analysis of the Go code |
| CodeQL | GitHub's semantic code analysis for Go |
| SonarCloud | coverage and scan, only when a `SONAR_TOKEN` secret is configured |

`-race` turns on Go's race detector, which matters in a binary that runs three goroutines. `-count=1` disables the test cache, so CI never reports a stale pass. The golangci-lint configuration enables `errcheck`, `staticcheck`, `errorlint`, `revive` and others; the few `#nosec` annotations in the simulator carry a one-line justification.

## What is not there yet

**Update:** two of the gaps below were closed after readers commented on this article. CI now has a coverage gate, and an integration test covers the window between the database commit and the offset commit. [Part 6](/articles/market-events-go-6-reader-feedback/) shows both.

- **A coverage gate.** Coverage is only produced for the optional SonarCloud step. A `go test -coverprofile` plus a threshold check would be easy to add.
- **Crash tests.** The behaviour "process dies after the database commit, before the offset commit" is guaranteed by the ordering in the loop and by the unique key, and the duplicate path is tested by publishing the same id twice. There is no test that actually kills the process at that point.
- **Tests for `cmd/`.** The `main` packages are wiring only and are excluded from Sonar's coverage.
- **Load tests.** The lab makes no throughput or latency claims, and there are no benchmarks.

## Takeaways

- Test pure logic with tables; test infrastructure assumptions against the real infrastructure.
- Let the test own its containers, so local and CI runs are identical.
- Assert the end state of the whole pipeline, including what must not happen (a duplicate in the archive, a second object on re-flush).

In part 5: the Terraform for S3 and Lambda, and running it against LocalStack.
