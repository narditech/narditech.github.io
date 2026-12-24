---
title: "crypto-conversion-lab, part 3: lazy offsets for global price adjustments"
slug: crypto-conversion-lab-3-lazy-offsets
date: 2027-01-05
summary: "One integer offset shifts the whole pricing book in O(1); prices materialize only when a quote is created, and issued quotes are never rewritten."
series: crypto-conversion-lab
part: 3
repo: https://github.com/narditech/crypto-conversion-lab
---

## The desk needs a big lever

Parts 1 and 2 covered who may act and how amounts are computed. This part covers a different operational need: sometimes the desk has to shift *every* price at once. Volatility picks up and spreads widen. A fee change passes through. A promotion discounts conversions for a weekend. In each case the adjustment is global — it applies to the whole book, not to one asset or one client.

The naive implementation rewrites stored data: iterate over quotes or price rows and update each one. That is O(n) work for what is conceptually one decision, and worse, it mutates history. A quote issued an hour ago at an agreed rate should stay exactly as issued; rewriting it destroys the audit trail that part 2 worked to create.

`crypto-conversion-lab` takes the opposite approach, borrowed from lazy propagation in segment trees and reduced to the one-dimensional case a pricing desk needs: keep the base prices untouched, keep one integer offset next to them, and fold the offset in only when a price is actually needed.

## One integer, O(1) adjustment

The whole mechanism is the `OffsetBook` class in `offsets.py`. Base prices are the synthetic seeds from part 1. The offset is an integer count of basis points, starting at zero:

```python
def apply_global_adjustment(self, delta_bps: int) -> int:
    """Shift every materialized price by ``delta_bps``. O(1)."""
    if self._offset_bps + delta_bps <= -BPS:
        raise ValueError("price offset must stay above -10000 bps")
    self._offset_bps += delta_bps
    self.adjustments += 1
    return self._offset_bps
```

That is the entire write path: one range check and one integer addition, regardless of how many quotes exist. The `adjustments` counter exists so the behavior is observable — one adjustment is one increment, never per-quote work. A parallel fee offset works the same way, with the effective fee floored at zero so a promotional adjustment can waive the fee but never make it negative:

```python
@property
def effective_fee_bps(self) -> int:
    return max(0, self._fee_bps + self._fee_offset_bps)
```

Desk operators reach these through `POST /desk/price-adjustment` and `POST /desk/fee-adjustment`, each taking a `delta_bps`. Both need the operator key in the `X-Desk-Key` header. A client token gets a 403, and the endpoints stay closed while no key is configured. Adjustments compose: +50 bps followed by -20 bps leaves the book at +30, because offsets are cumulative rather than absolute settings.

## Materialization happens at quote time

A price is only *materialized* — base price times one plus offset — when something needs the current number, which in practice means when a new quote is created or when someone reads `GET /prices`:

```python
def materialize(self, asset: str) -> Decimal:
    """Current price of one unit of ``asset`` in USD, offset applied."""
    factor = Decimal(1) + Decimal(self._offset_bps) / BPS
    return self._base[asset] * factor
```

At +50 bps, BTC materializes at 97,485 USD instead of the 97,000 base. The quote endpoint reads the rate and effective fee under a lock, computes `amount_out` as in part 2, and stores those concrete numbers on the order row. From that moment the quote is frozen. A later adjustment changes future quotes only; it never reaches back into stored rows, because there is nothing to reach back into — the offset lives beside the base prices, not inside orders.

This is the property that makes the big lever safe to pull while an agent is mid-conversation with a client. Quotes already shown to the client keep their rate until they expire. New quotes reflect the new stance immediately. No migration, no backfill, no window where half the book is adjusted and half is not.

## The offset cancels in internal crosses — on purpose

There is a subtlety worth stating plainly, because it surprises people. The conversion rate between two assets in the same book is a ratio of materialized prices, and the global factor appears in both numerator and denominator:

```python
def rate(self, from_asset: str, to_asset: str) -> Decimal:
    return self.materialize(from_asset) / self.materialize(to_asset)
```

So a global price offset cancels out of internal crosses: BTC-to-ETH is unchanged by a uniform shift. That is by design. A global adjustment moves the whole book against the outside world — fiat on/off ramps, reporting valuations, the USD prices shown by `GET /prices` — without distorting relative prices inside the book. What changes what the client actually receives on an internal conversion is the fee offset, which is why the two levers are separate. If a client wants spreads widened on conversions themselves, that is a fee adjustment; if they want the book repriced against the dollar, that is a price adjustment. Keeping the levers distinct keeps each conversation honest.

## Honest limits

The book is in-memory, guarded by a threading lock in the app process. That is fine for a single-process lab and keeps the mechanism legible, but it means offsets do not survive a restart and would need shared storage — a row in the database, read at quote time — before running multiple replicas. The laziness would survive that change intact: one stored integer, read on materialization, is still O(1) to adjust.

That is the pattern worth carrying into client work. When a global change is conceptually one decision, represent it as one value and apply it at read time, instead of fanning it out into stored rows you then have to defend as history.

Next: part 4, the guardrail eval suite — eight scenarios that try to break these rules and pass only if the server holds.
