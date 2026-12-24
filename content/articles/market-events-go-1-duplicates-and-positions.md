---
title: "market-events-go, part 1: positions that do not double count"
slug: market-events-go-1-duplicates-and-positions
date: 2026-12-16
summary: "For a position book, a duplicated fill is not a cosmetic issue."
series: market-events-go
part: 1
repo: https://github.com/narditech/market-events-go
---
# Positions that do not double count

Kafka's default delivery guarantee for a consumer that commits offsets after processing is at-least-once. That is the right default: it never loses a message. It also means that, after a crash or a rebalance, the same message can be delivered again. For a position book, a duplicated fill is not a cosmetic issue. It changes the quantity, the average price and the realized PnL, and the error only surfaces when someone reconciles the numbers.

[market-events-go](https://github.com/narditech/market-events-go) is a portfolio lab I wrote in Go around that problem. It moves fictional market events through Kafka into PostgreSQL. The instruments (`NRD-ALPHA`, `NRD-BETA`, `NRD-GAMMA`) and books (`BOOK-NORTH`, `BOOK-SOUTH`) are made up, and the README says it plainly: nothing is connected to an exchange, broker, bank or client, and the lab makes no claims about throughput, latency or production readiness.

This first article covers the domain rules. The following parts cover the architecture, the transactional outbox, testing and infrastructure.

## Three kinds of events

| Type | Required fields | Effect |
| --- | --- | --- |
| `price_tick` | instrument, price | Append a price row. No position change. |
| `trade_fill` | book, side, quantity, price | Average-cost position update. |
| `position_update` | book, side, quantity, price, reason | Same position math, with `transfer_in`, `transfer_out` or `correction`. |

(from the README)

Validation (`internal/event/validate.go`) is strict and specific per type. A few of the rules:

```go
var (
	idPattern         = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	instrumentPattern = regexp.MustCompile(`^[A-Z][A-Z0-9-]{1,31}$`)
	accountPattern    = regexp.MustCompile(`^BOOK-[A-Z0-9-]{1,24}$`)
	decimalPattern    = regexp.MustCompile(`^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,8})?$`)
)
```

- Prices and quantities are decimal strings with at most 8 fractional digits and must be greater than zero. No floats, no exponents, no leading zeros.
- `occurred_at` must be set and cannot be more than five minutes in the future.
- A price tick must not carry a book, side, quantity or reason; a fill must not carry a reason.
- `transfer_in` must be a buy and `transfer_out` must be a sell.

Invalid events are counted on a metric, logged and skipped, so one bad record does not block the partition.

## The event id is the idempotency key

Every event carries an id, and the database enforces uniqueness on it. The first statement of the transaction that records an event is:

```go
err = tx.QueryRow(ctx, `
	INSERT INTO audit_trail (event_id, event_type, instrument, account_id, payload, status)
	VALUES ($1, $2, $3, NULLIF($4, ''), $5::jsonb, 'accepted')
	ON CONFLICT (event_id) DO NOTHING
	RETURNING event_id
`, e.ID, string(e.Type), e.Instrument, e.AccountID, payload).Scan(&inserted)
if errors.Is(err, pgx.ErrNoRows) {
	return Result{Duplicate: true}, nil
}
```

(`internal/store/store.go`)

If the id already exists, `ON CONFLICT DO NOTHING` inserts nothing, `RETURNING` returns no row, and the function reports a duplicate before touching positions. The deferred rollback closes the transaction. Because the uniqueness check and the position update are in the same transaction, there is no window in which a duplicate can slip through between "check" and "apply".

This is what makes at-least-once delivery safe here. If the process stops after the database commit and before the Kafka offset commit, the next start reads the same message, finds the id and skips it.

## Average-cost positions with a signed quantity

The position logic lives in `internal/position/position.go`, a pure package with no I/O. A position is three decimals:

```go
type Position struct {
	Quantity     decimal.Decimal
	AveragePrice decimal.Decimal
	RealizedPnL  decimal.Decimal
}
```

Quantity is signed: positive is long, negative is short. `Apply` returns a new position and never mutates the receiver. It handles four cases:

1. **Flat:** the fill opens a position at the fill price.
2. **Same direction:** quantities add, and the average price is the notional-weighted average of the old leg and the new fill.
3. **Opposite direction, partial:** the closed quantity realizes PnL against the average price; the average of the remaining leg is unchanged.
4. **Opposite direction, larger than the position:** the old position closes completely, PnL is realized on the closed part, and the remainder opens on the other side at the fill price.

```go
closeQty := minDecimal(p.Quantity.Abs(), delta.Abs())
var tradePnL decimal.Decimal
if p.Quantity.IsPositive() {
	tradePnL = closeQty.Mul(price.Sub(p.AveragePrice))
} else {
	tradePnL = closeQty.Mul(p.AveragePrice.Sub(price))
}
realized := p.RealizedPnL.Add(tradePnL.Round(priceDecimals))
```

A worked example straight from the tests: buy 10 at 100, then buy 10 at 130. The average is (10 x 100 + 10 x 130) / 20 = 115. Sell 5 at 140: realized PnL is 5 x (140 - 115) = 125, and 15 remain at 115. Buy 10 at 100 and sell 14 at 110: the long closes with 10 x 10 = 100 of PnL and the book is now short 4 at 110.

## Rounding is part of the contract

Average price and the PnL added by each change are rounded to 8 decimal places, half away from zero (`shopspring/decimal`'s `Round`). And the next change uses the stored, rounded average, not an unrounded rational:

```go
{
	name:    "later trade uses the rounded average",
	steps:   []step{{Buy, "1", "1"}, {Buy, "2", "2"}, {Buy, "3", "3"}},
	wantQty: "6", wantAvg: "2.33333334", wantPnL: "0",
},
```

(`internal/position/position_test.go`)

After the first two fills the average is 5/3, stored as 1.66666667. The third fill computes (3 x 1.66666667 + 3 x 3) / 6 = 2.333333335, which rounds to 2.33333334. Using the unrounded 5/3 would give 2.33333333.

That choice matters because the database stores positions as `NUMERIC(30, 8)`. If the in-memory math used more precision than the database keeps, a process that restarts and reloads its position from Postgres would compute different numbers from one that did not. Rounding at every step, to the same scale as storage, makes the result depend only on the sequence of events.

## What is stored

- `audit_trail`: one row per accepted event, unique on `event_id`.
- `price_ticks`: one row per tick.
- `position_ledger`: the position after each fill or update.
- `positions`: the current projection per book and instrument, used to compute the next ledger row.
- `archive_outbox` and `archive_deliveries`: the path to S3, covered in part 3.
- `archive_claims`: short leases that reserve outbox rows for one flusher, also in part 3.

All tables except `positions` and `archive_claims` are append-only by convention in the code; the lab does not add database triggers to enforce it.

## Takeaways

- With at-least-once delivery, idempotency belongs in the same transaction as the side effect.
- Keep financial math in a pure package with table-driven tests.
- Round to the storage scale at every step, so a replay always reproduces the same numbers.

In part 2: how the producer, the consumer, PostgreSQL, S3 and a Lambda fit together.
