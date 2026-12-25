---
title: "trade-recon, part 1: what a trade reconciliation actually has to catch"
slug: trade-recon-1-the-business-problem
date: 2026-12-15
summary: "What a trade reconciliation has to catch before trades settle, and the rules that decide which single result each trade gets."
series: trade-recon
part: 1
repo: https://github.com/narditech/trade-recon
---

# What a trade reconciliation actually has to catch

Every day, before trades settle, capital-markets operations teams run a control that sounds trivial: compare what we booked internally with what the broker or custodian confirmed. If both sides agree, the trade can settle cleanly. If they disagree, somebody has to fix it before money and securities move.

[trade-recon](https://github.com/narditech/trade-recon) is an open-source reference implementation of that control. It is a portfolio project, not a production system, and it is small on purpose: the interesting part is not the volume of code but the rules it has to get right. This first article is about those rules. Later parts cover the architecture, the matching trade-offs, the test suite and the AWS infrastructure.

## Two sides of the same trade

A trade in trade-recon is a single record as seen by one side of the reconciliation. The model is a frozen Pydantic object:

```python
class Source(StrEnum):
    INTERNAL = "INTERNAL"  # our booking system
    EXTERNAL = "EXTERNAL"  # broker / custodian confirmation


class Trade(BaseModel):
    """A single trade record as seen by one side of the reconciliation."""

    model_config = ConfigDict(frozen=True)

    source: Source
    trade_ref: str = Field(min_length=1, max_length=64)
    isin: str = Field(pattern=r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
    side: Side
    quantity: Decimal = Field(gt=0)
    price: Decimal = Field(gt=0)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    counterparty: str = Field(min_length=1, max_length=64)
    trade_date: date
    settlement_date: date
    executed_at: datetime
```

(`src/recon/models.py`)

The question is never just "do these two records match?". It is "in which way do they not match?", because each kind of difference is handled by a different person with a different fix.

## Eight outcomes, one per trade

The engine classifies every input trade into exactly one result:

| Status | Meaning |
|---|---|
| `MATCHED` | quantity equal, price within tolerance (default 0.5 bp), same settlement date |
| `TERMS_BREAK` | same reference, but instrument, side, counterparty, trade date or currency differ |
| `PRICE_BREAK` | price differs beyond tolerance, difference reported in basis points |
| `QUANTITY_BREAK` | quantities differ |
| `SETTLEMENT_DATE_BREAK` | economics agree, settlement dates do not |
| `MISSING_EXTERNAL` | we booked it, the broker never confirmed |
| `MISSING_INTERNAL` | the broker confirmed it, we never booked it |
| `DUPLICATE` | same reference received twice from the same side |

The "exactly one" part matters. A reconciliation that silently drops a trade is worse than one that reports too many breaks, because nobody goes looking for a trade they do not know exists. In `reconcile()` each trade is stored in a per-side dictionary, and every path removes it from there and appends one result: matched in the reference pass, matched or broken in the economic pass, or reported as missing. Duplicates never enter the dictionary; they get their own `DUPLICATE` result. A test builds five internal and three external trades and asserts that every reference shows up in the output:

```python
def test_every_trade_accounted_for(make_trade):
    trades = [make_trade(ref=f"I{i}") for i in range(5)] + [
        make_trade(source=Source.EXTERNAL, ref=f"E{i}", quantity=Decimal(100 + i)) for i in range(3)
    ]
    results = reconcile(trades)
    internal_refs = {r.internal_ref for r in results if r.internal_ref}
    external_refs = {r.external_ref for r in results if r.external_ref}
    assert internal_refs == {f"I{i}" for i in range(5)}
    assert external_refs == {f"E{i}" for i in range(3)}
```

(`tests/test_matching.py`)

## The order of the checks is a design choice

Once two trades are paired, `compare()` checks the terms of the trade first, then quantity, then price, then settlement date, and returns the first break it finds:

```python
mismatches = _term_mismatches(internal, external)
if mismatches:
    return ReconResult(status=BreakType.TERMS_BREAK, details=mismatches, **base)

qty_diff = abs(internal.quantity - external.quantity)
if qty_diff > tol.quantity_abs:
    return ReconResult(status=BreakType.QUANTITY_BREAK, ...)

diff_bps = _price_diff_bps(internal.price, external.price)
if diff_bps > tol.price_bps:
    return ReconResult(status=BreakType.PRICE_BREAK, ...)

if internal.settlement_date != external.settlement_date:
    return ReconResult(status=BreakType.SETTLEMENT_DATE_BREAK, ...)

return ReconResult(status=BreakType.MATCHED, **base)
```

(`src/recon/matching.py`, abbreviated)

That means a trade with both a wrong quantity and a wrong price is reported as a quantity break. It is a deliberate simplification: one status per pair keeps the output easy to count and route. A production version might report all differences at once; here the `details` dictionary carries the numbers for the break that was found.

## Precision is a business rule, not a detail

Two rules in the model prevent a whole class of false breaks.

First, prices and quantities are `Decimal` end to end, and floats are rejected before they ever become a `Decimal`:

```python
@field_validator("quantity", "price", mode="before")
@classmethod
def _reject_floats(cls, value: object) -> object:
    if isinstance(value, float):
        raise ValueError("use strings or Decimal for monetary values, not float")
    return value
```

Over HTTP, `"price": 189.25` returns a 422 and `"price": "189.25"` is accepted. A float like 101.105 cannot be represented exactly in binary: `Decimal(101.105)` is `101.10500000000000397...`. A reconciliation that compares values like that against exact broker prices creates noise for an operations team. Rejecting floats at the edge is cheaper than explaining that noise later.

Second, timestamps must be timezone-aware and are normalized to UTC, and the settlement date cannot precede the trade date. ISINs are validated by format (two letters, nine alphanumerics, one digit). The format check does not verify the ISIN check digit; that would be a natural next step.

## Tolerance belongs to the business

The default price tolerance is half a basis point and quantities must match exactly. Both live in a small frozen dataclass that is passed into each run:

```python
@dataclass(frozen=True)
class Tolerances:
    price_bps: Decimal = Decimal("0.5")  # half a basis point
    quantity_abs: Decimal = Decimal("0")  # quantities must match exactly by default
```

Different desks, instruments and brokers accept different tolerances. Making it a per-run parameter, instead of a constant buried in the code, keeps that decision where it belongs: with the people who own the control. A test shows that a quantity difference of 1 becomes a match when `quantity_abs=Decimal("1")`.

## What the service around it does

The engine is wrapped in a small application service (`src/recon/service.py`) that ingests trades, runs the reconciliation for a trade date and records each step in a hash-chained audit log. A FastAPI app exposes it:

- `POST /trades` to ingest a trade
- `POST /recon/{date}` to run the reconciliation and return a summary per status
- `GET /recon/{date}/breaks` to list only the breaks
- `GET /audit/verify` to check the audit chain

There is also a Kafka consumer that validates messages and sends invalid ones to a dead-letter topic. By default the service keeps trades in memory. Setting `DATABASE_URL` stores them in SQLite or PostgreSQL, as [part 6](/articles/trade-recon-6-restart-safe-duplicates/) explains. Audit entries are still kept in memory. Part 2 goes into how the pieces fit and why the core has no framework dependencies.

## Try it

```bash
pip install -e ".[dev]"
pytest                      # fails below 90% coverage
uvicorn recon.api:app --reload
```

The code is MIT-licensed at [github.com/narditech/trade-recon](https://github.com/narditech/trade-recon). In part 2: the architecture, and why the domain does not know that FastAPI or Kafka exist.
