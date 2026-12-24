---
title: "market-events-go, part 6: what readers found, and what changed in the code"
slug: market-events-go-6-reader-feedback
date: 2026-12-21
summary: "Four technical comments on part 4 became a consumer redelivery test, an outbox retry test and a coverage gate in CI."
series: market-events-go
part: 6
repo: https://github.com/narditech/market-events-go
---
# What readers found, and what changed in the code

Part 5 closed the [market-events-go](https://github.com/narditech/market-events-go) series, but the comments on part 4, about testing against real PostgreSQL, Kafka and S3, deserved a follow-up. Four readers left technical comments on LinkedIn and X, and two of them found the same untested failure window on different platforms. This part walks through what they raised and what [pull request #1](https://github.com/narditech/market-events-go/pull/1) changed in response.

## What the readers pointed out

**Publishing twice versus reading twice.** The integration test in part 4 publishes `fill-0001` twice and checks that the duplicate never reaches the archive. Tom Swift commented on X about the other case, publishing once and reading twice: if the consumer stops after PostgreSQL commits and before it commits the Kafka offset, Kafka delivers the same message again after the restart. He suggested stopping the consumer in that window, restarting it, and checking that there is still only one record in the archive.

Dmitry Chehovsky made the same point on LinkedIn, independently. He suggested killing or pausing the consumer mid-processing to prove that redelivery leaves the ledger and positions intact. The consumer in this lab handles one message at a time, so the window to test is between handling a message and committing its offset.

**The flusher's other failure window.** Part 4 mentioned a unit test showing that an S3 upload error must not mark anything as delivered. Gagan deep pointed out on LinkedIn the opposite order: the upload succeeds, and then recording the delivery in PostgreSQL fails. He also asked what would happen with several flushers running at the same time, which would need something like `FOR UPDATE SKIP LOCKED` to avoid duplicate uploads.

**A coverage gate.** Hafid Chetouani agreed on X that using Testcontainers for the critical path (idempotency, outbox, `ON CONFLICT`) catches bugs that unit tests and mocks miss, and called a coverage gate a solid next step. Part 4 had already admitted that gap: coverage was only produced for the optional SonarCloud step, and nothing failed the build.

## 1. A redelivery test for the crash window

The production loop processes one message at a time: it fetches, handles, and only then commits the offset.

```go
if err := l.Handle(ctx, msg); err != nil {
	// ...
	return err
}
if err := l.Reader.CommitMessages(ctx, msg); err != nil {
	// ...
	return fmt.Errorf("commit offset: %w", err)
}
```

(`internal/consume/loop.go`)

Handling writes the audit row, the position and the outbox row in one PostgreSQL transaction. If the process dies after that commit and before the offset commit, the message is delivered again. The redelivery is safe because of the audit insert:

```sql
INSERT INTO audit_trail (event_id, event_type, instrument, account_id, payload, status)
VALUES ($1, $2, $3, NULLIF($4, ''), $5::jsonb, 'accepted')
ON CONFLICT (event_id) DO NOTHING
RETURNING event_id
```

(`internal/store/store.go`, `Record`)

When the event id is already there, the insert returns no row, `Record` reports a duplicate, and the position and the outbox are not touched. What was missing was a test that goes through the crash window.

The new integration test, `TestConsumerCrashBeforeOffsetCommit` in `internal/integration/redelivery_test.go`, goes through that window against the real PostgreSQL and Kafka containers. It simulates the crash through the loop's existing `Reader` interface, without changing the production loop:

```go
// crashBeforeCommit lets FetchMessage succeed and fails CommitMessages so the
// test can stop in the window after Store.Record and before the offset commit.
type crashBeforeCommit struct {
	inner consume.Reader
	err   error
}

func (c crashBeforeCommit) FetchMessage(ctx context.Context) (kafka.Message, error) {
	return c.inner.FetchMessage(ctx)
}

func (c crashBeforeCommit) CommitMessages(context.Context, ...kafka.Message) error {
	return c.err
}
```

It publishes one fill, `fill-crash-1`, and runs a consumer whose offset commit fails, so the loop stops with that error. It then checks that the event was recorded once: one audit row, one ledger row, one pending outbox row, and a position of 10 at 100.

A second consumer then starts in the same consumer group. Because the offset was never committed, Kafka redelivers the message. After the restarted consumer handles it, the test asserts the same counts again, with no deliveries yet and the same position. Finally it flushes the outbox and checks that the archive has one object with one JSONL line, containing `fill-crash-1` exactly once.

One caveat, stated plainly: the test fails the offset commit instead of killing the process. It exercises the same window and the same redelivery, but it is not a process kill.

## 2. The flusher when the delivery record fails

The flusher uploads a batch and only then records the delivery:

```go
if err := f.Upload.Upload(ctx, key, body); err != nil {
	return err
}
if err := f.Store.MarkDelivered(ctx, ids, key); err != nil {
	return err
}
```

(`internal/archive/flusher.go`, `flushDay`)

The new unit test, `TestFlushMarkDeliveredErrorLeavesRowsPendingAndRetries`, uses an in-memory outbox whose `MarkDelivered` fails and an in-memory uploader. The first flush must return the error, upload one object, and leave the row pending with nothing marked. With the error cleared, the second flush uploads again to the same object key, marks the row delivered, and leaves nothing pending.

The same key matters. The object key is built from the first and last outbox ids in the batch (`outbox-%d-%d.jsonl`), so retrying an unchanged batch overwrites the same object instead of creating a second copy. As part 3 explained, if new rows arrive before the retry, the batch grows, the key changes, and events can appear in two objects.

**Concurrent flushers.** The pull request does not add locking. The pending query lists rows that have no delivery record and does not claim them:

```sql
SELECT o.id, o.event_id, o.payload, o.created_at
FROM archive_outbox o
LEFT JOIN archive_deliveries d ON d.outbox_id = o.id
WHERE d.outbox_id IS NULL
```

(`internal/store/store.go`, `Pending`)

So two flushers could read and upload the same batch. A comment added on `Store.Pending`, and a new line in the README limits, explain the choice: the lab runs one flusher in the consumer process, `MarkDelivered` is idempotent (`ON CONFLICT (outbox_id) DO NOTHING`), and a retry of the same batch rewrites the same object key. `FOR UPDATE SKIP LOCKED` would only help if the transaction stayed open across the S3 upload, holding a database lock while waiting on the network, or if the schema gained a claim column.

**Update:** [pull request #3](https://github.com/narditech/market-events-go/pull/3) later added the claim, as a separate `archive_claims` table with a 30-second lease, and made the daily summary count each event id once. [Part 3](/articles/market-events-go-3-transactional-outbox/) describes how it works.

## 3. A coverage gate in CI

CI now has a coverage gate step, `make cover-check`, after `go test -race`:

```make
# Floor for statement coverage of ./internal (cmd/ is excluded, matching Sonar).
COVER_MIN ?= 70

cover:
	go test -count=1 -timeout 25m -covermode=atomic -coverpkg=./internal/... -coverprofile=$(COVERPROFILE) ./...
```

(`Makefile`)

`cover-check` fails if the total from `go tool cover -func` is below `COVER_MIN`. `-coverpkg=./internal/...` lets the integration tests count toward the packages they exercise, such as `store` and `consume`, and `cmd/` is excluded, matching SonarCloud. The optional SonarCloud coverage step now uses the same flags.

Measured statement coverage on the pull request is 72.7%, as printed by the CI log: `coverage 72.7% (floor 70%)`. That is why the floor is 70% and not the 90% used in trade-recon: a higher floor would fail the suite as it stands today. The gate stops coverage from sliding back; it does not replace the tests above, since coverage shows which lines ran, not whether the rules are right.

## What changed, in short

| Reader feedback | Change in PR #1 |
|---|---|
| Redelivery after a crash between the database commit and the offset commit (Tom Swift on X, Dmitry Chehovsky on LinkedIn) | `TestConsumerCrashBeforeOffsetCommit`, an integration test with real PostgreSQL and Kafka |
| Delivery record fails after a successful S3 upload (Gagan deep on LinkedIn) | `TestFlushMarkDeliveredErrorLeavesRowsPendingAndRetries`, a unit test of the retry |
| Several flushers at once (Gagan deep on LinkedIn) | Documented as a known limit on `Store.Pending` and in the README; implemented later, in PR #3 |
| Coverage gate in CI (Hafid Chetouani on X) | `make cover-check` in CI, 70% floor, 72.7% measured |

The pull request changes 6 files (+285, -3), and its CI run passed, including the new coverage gate.

Thank you to everyone who commented. A review that finds the untested window made the repository better.

Pull request: [github.com/narditech/market-events-go/pull/1](https://github.com/narditech/market-events-go/pull/1)

The code is MIT-licensed at [github.com/narditech/market-events-go](https://github.com/narditech/market-events-go).
