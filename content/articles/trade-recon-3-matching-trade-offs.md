---
title: "trade-recon, part 3: two-pass matching and the trade-off I chose to keep"
slug: trade-recon-3-matching-trade-offs
date: 2026-12-22
summary: "The engine has to decide that those two records describe the same trade, and that decision is where most of the design effort went."
series: trade-recon
part: 3
repo: https://github.com/narditech/trade-recon
---
# Two-pass matching and the trade-off I chose to keep

If every broker confirmation carried your own trade reference, reconciliation would be a dictionary lookup. In practice references often differ between systems: your booking says `OUR-1`, the broker's confirmation says `BRK-881`. The engine has to decide that those two records describe the same trade, and that decision is where most of the design effort in [trade-recon](https://github.com/narditech/trade-recon) went.

This article walks through `reconcile()` in `src/recon/matching.py`, explains the greedy choice it makes, and shows a concrete case where that choice is not optimal.

## Step 0: split by side and catch duplicates

```python
internal: dict[str, Trade] = {}
external: dict[str, Trade] = {}
for t in trades:
    book = internal if t.source is Source.INTERNAL else external
    if t.trade_ref in book:
        results.append(
            ReconResult(
                status=BreakType.DUPLICATE,
                ...
            )
        )
        continue
    book[t.trade_ref] = t
```

Each side gets its own dictionary keyed by reference. The first occurrence of a reference is kept; any repeat from the same side becomes a `DUPLICATE` result and never takes part in matching. This is also how redelivered Kafka messages surface (part 2): visible, but not double-matched.

## Pass 1: same reference on both sides

```python
for ref in sorted(set(internal) & set(external)):
    results.append(compare(internal.pop(ref), external.pop(ref), tol))
```

When both sides share a reference, they are paired unconditionally and handed to `compare()`, which decides between `MATCHED` and a specific break. A shared reference only says that both sides claim the same trade, so `compare()` first checks that instrument, side, counterparty, trade date and currency agree, and reports `TERMS_BREAK` when they do not. Note the `pop`: once paired, a trade leaves the pool, which is what guarantees that no trade is counted twice.

## Pass 2: pairing on economics

The leftovers are grouped by an economic key defined on the model:

```python
@property
def match_key(self) -> tuple[str, str, str, date, str]:
    """Economic key used when references differ between systems."""
    return (self.isin, self.side.value, self.counterparty.upper(), self.trade_date, self.currency)
```

(`src/recon/models.py`)

Two records with different references are only considered the same trade if they agree on instrument, direction, counterparty (case-insensitive), trade date and currency. Quantity, price and settlement date are deliberately not part of the key: those are exactly the fields where breaks happen, so they are used to choose between candidates and then compared.

```python
candidates: dict[tuple, list[Trade]] = defaultdict(list)
for t in external.values():
    candidates[t.match_key].append(t)

for ref in sorted(internal):
    trade = internal[ref]
    pool = candidates.get(trade.match_key, [])
    if not pool:
        results.append(ReconResult(status=BreakType.MISSING_EXTERNAL, internal_ref=ref, isin=trade.isin))
        continue
    best = min(pool, key=lambda e: (abs(e.quantity - trade.quantity), abs(e.price - trade.price), e.trade_ref))
    pool.remove(best)
    results.append(compare(trade, best, tol))

for pool in candidates.values():
    for leftover in sorted(pool, key=lambda e: e.trade_ref):
        results.append(
            ReconResult(status=BreakType.MISSING_INTERNAL, external_ref=leftover.trade_ref, isin=leftover.isin)
        )
```

The selection rule is: closest quantity, then closest price, then the lowest external reference as a final tie-breaker. Every external confirmation that is still in a pool at the end becomes `MISSING_INTERNAL`.

A test pins the behaviour: one booking of 100 and two confirmations of 50 and 100 with different references. The 100 is matched and the 50 is reported as missing internally:

```python
def test_economic_match_picks_closest_quantity(make_trade):
    results = reconcile(
        [
            make_trade(ref="OUR-1", quantity=Decimal("100")),
            make_trade(source=Source.EXTERNAL, ref="BRK-1", quantity=Decimal("50")),
            make_trade(source=Source.EXTERNAL, ref="BRK-2", quantity=Decimal("100")),
        ]
    )
    matched = [r for r in results if r.status is BreakType.MATCHED]
    assert matched[0].external_ref == "BRK-2"
    assert any(r.status is BreakType.MISSING_INTERNAL and r.external_ref == "BRK-1" for r in results)
```

## The trade-off: greedy is not optimal

Pass 2 is greedy. It visits internal trades in reference order and gives each one the best remaining candidate, without considering what that choice costs the trades that come after.

Here is a case where that matters. Two bookings, `I1` for 100 and `I2` for 104, and two confirmations, `E1` for 104 and `E2` for 120, all with the same economic key:

```python
for r in reconcile([
    t("INTERNAL", "I1", "100"), t("INTERNAL", "I2", "104"),
    t("EXTERNAL", "E1", "104"), t("EXTERNAL", "E2", "120"),
]):
    print(r.status, r.internal_ref, r.external_ref, r.details)
```

Output against the current code:

```
QUANTITY_BREAK I1 E1 {'internal': '100', 'external': '104', 'diff': '4'}
QUANTITY_BREAK I2 E2 {'internal': '104', 'external': '120', 'diff': '16'}
```

`I1` is visited first and takes `E1`, because 104 is the closest quantity to 100. That leaves `E2` for `I2`. An optimal assignment would pair `I2` with `E1` (an exact match) and leave `I1` against `E2` as a single quantity break.

So why keep the greedy version?

**Explainability.** In a control process, every pairing has to be defensible to the analyst who works the break. "Same economics, nearest quantity, processed in reference order" is a rule a person can verify by hand. A global optimisation can produce pairings that are correct in aggregate but hard to justify one by one.

**Determinism.** Every iteration is sorted (internal references, the tie-breaker on external references, the leftovers), so the same input always produces the same output. That makes runs comparable from one day to the next and makes test failures reproducible.

**Cost and scope.** Within one economic key, the greedy pass does a linear scan of the candidate pool per booking. Pools are usually small, because the key already narrows candidates to the same instrument, side, counterparty, date and currency. The pathological case needs several near-identical trades under the same key, which is exactly the situation where an analyst will look at the breaks anyway.

**Containment.** If the business decides the extra breaks are not acceptable, the change is local: replace the `min(...)` loop inside each economic key with a minimum-cost assignment (for example the Hungarian algorithm on the quantity and price differences). Nothing else in the service, the API or the consumer would change.

## A related choice: what a pairing means

Because pass 2 pairs on economics, a `QUANTITY_BREAK` from pass 2 says "these are probably the same trade with the wrong quantity". The alternative would be to only pair exact economic matches and report everything else as two `MISSING` results. That is safer against wrong pairings, but it hides the much more common case of a single field being wrong and doubles the number of items an analyst has to look at. The engine keeps the details of each break (`internal`, `external`, `diff` or `diff_bps`) so the analyst can quickly spot a pairing that does not make sense.

## Takeaways

- Separate the key that decides "same trade" from the fields that decide "matched".
- Make the selection deterministic, including the tie-breaker.
- Choose explainable over optimal for a control, write down when it is not optimal, and keep the upgrade path inside one function.

In part 4: how the test suite pins these rules down, and what its 100% coverage number does and does not mean.
