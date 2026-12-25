---
title: "trade-recon, part 4: tests as the specification, and what 100% coverage does not tell you"
slug: trade-recon-4-testing-and-quality
date: 2026-12-23
summary: "Which promises the tests actually pin down, and what keeps them honest over time."
series: trade-recon
part: 4
repo: https://github.com/narditech/trade-recon
---
# Tests as the specification, and what 100% coverage does not tell you

When I wrote this article, running `pytest` on [trade-recon](https://github.com/narditech/trade-recon) printed a reassuring line:

```
TOTAL                     249      0   100%
Required test coverage of 90% reached. Total coverage: 100.00%
30 passed
```

Coverage is a useful smoke alarm. It catches code that no test executes. But a test can execute a line without checking anything about it, so the number says little about whether the business rules are right. This article is about the other question: which promises do the tests actually pin down, and what keeps them honest over time.

## The tests read like the rules

The test files mirror the domain: `test_models.py`, `test_matching.py`, `test_audit.py` and `test_api_and_consumer.py`. A shared fixture builds a valid trade and lets each test override only the field it cares about:

```python
@pytest.fixture
def make_trade():
    def _make(source: Source = Source.INTERNAL, ref: str = "T1", **overrides) -> Trade:
        data = dict(
            source=source,
            trade_ref=ref,
            isin="US0378331005",
            side=Side.BUY,
            quantity=Decimal("100"),
            price=Decimal("189.25"),
            ...
        )
        data.update(overrides)
        return Trade(**data)

    return _make
```

(`tests/conftest.py`, abbreviated)

That keeps every test to the one line that matters. For example, the boundaries of the price tolerance:

```python
def test_price_within_half_bps_tolerance_matches(make_trade):
    # 189.25 vs 189.259 -> ~0.48 bps
    results = reconcile([make_trade(), make_trade(source=Source.EXTERNAL, price=Decimal("189.259"))])
    assert statuses(results) == [BreakType.MATCHED]


def test_price_break_reports_bps(make_trade):
    results = reconcile([make_trade(), make_trade(source=Source.EXTERNAL, price=Decimal("189.50"))])
    (r,) = results
    assert r.status is BreakType.PRICE_BREAK
    assert r.details["diff_bps"] == "13.19"
```

The second test asserts the exact string an analyst would see. If someone changes the rounding or the base of the bps calculation, this test fails and forces a conversation.

## Invariants, not just examples

A few tests protect properties that must hold for any input, not just a specific case.

**Nothing disappears.** `test_every_trade_accounted_for` reconciles five bookings against three confirmations and checks that every internal and every external reference appears in the results.

**Duplicates never double-match.** Two identical bookings and one confirmation must produce exactly one `MATCHED` and one `DUPLICATE`.

**Precision rules hold at every edge.** The model rejects floats (`test_rejects_float_prices`), and so does the HTTP API with a 422 (`test_rejects_float_price_with_422`). Naive datetimes are rejected, aware ones are normalized to UTC, and settlement cannot precede the trade date.

## Testing the audit trail by attacking it

The audit log (`src/recon/audit.py`) is append-only and hash-chained. Each entry stores the SHA-256 of the previous hash plus the canonical JSON of its sequence number, timestamp, event and payload:

```python
def _canonical(payload: dict[str, Any]) -> str:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)


def chain_hash(prev_hash: str, payload: dict[str, Any]) -> str:
    return hashlib.sha256((prev_hash + _canonical(payload)).encode()).hexdigest()
```

`sort_keys=True` and fixed separators matter: the same payload must always serialize to the same bytes, otherwise verification would fail on harmless reordering.

`verify()` walks the chain from a genesis value of 64 zeros and returns the first sequence number whose link or hash does not match. The tests treat it as a security control and try to break it:

```python
def test_tampering_with_payload_is_detected():
    log = AuditLog()
    log.record("x", {"amount": "100"})
    log.record("y", {"amount": "200"})
    entries = log.store._entries
    entries[0] = replace(entries[0], payload={"amount": "999"})
    assert log.verify() == (False, 1)


def test_deleting_an_entry_is_detected():
    log = AuditLog()
    for i in range(3):
        log.record("x", {"i": i})
    del log.store._entries[1]
    assert log.verify() == (False, 3)
```

Editing entry 1 is caught at entry 1. Deleting entry 2 is caught at entry 3, because entry 3's `prev_hash` no longer points at its predecessor.

One limit is worth stating plainly. This is tamper-evident, not tamper-proof. Anyone who can rewrite the entire log can recompute every hash from genesis and produce a valid chain. Dropping the newest entries is also invisible, because a shorter chain is still valid. The usual remedy for both is to anchor the latest hash somewhere the writer cannot change: a separate system, a write-once bucket or a signed daily statement. The repository does not do that yet. The PostgreSQL schema adds a trigger that rejects `UPDATE` and `DELETE` on `audit_log`, but database administrators can still disable triggers, and the Python service does not use that table yet.

## What the 100% excludes

Two blocks are marked `# pragma: no cover`: the async Kafka loop in `consumer.py` and the module's `__main__` entry point. They need a running broker, so they are not unit-tested. The logic inside the loop is extracted into `handle_message()`, which has its own tests for a valid and an invalid message, including the assertion that nothing is written to the audit log when validation fails.

So the honest summary is: 100% of the code that can run without infrastructure is executed by tests, and the infrastructure-facing loop is kept small enough to review by eye. Integration tests against a real broker (for example with Testcontainers) would be the next step.

**Update:** the suite has grown since. It now covers the SQL adapter from [part 6](/articles/trade-recon-6-restart-safe-duplicates/), on SQLite and on PostgreSQL, and total coverage is a little under 99%, because a few defensive branches are not executed. The gate below did not move.

## The gate: 90%, enforced

Coverage is not just reported, it is enforced through pytest options in `pyproject.toml`:

```toml
[tool.pytest.ini_options]
pythonpath = ["src"]
addopts = "--cov=recon --cov-report=term-missing --cov-fail-under=90"
```

Any `pytest` run, local or in CI, fails below 90%. The gate is a floor, not the target: it stops the suite from quietly eroding while leaving room for code that is legitimately hard to unit-test.

## CI: fast feedback, in order

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request, with read-only repository permissions:

```yaml
jobs:
  test:
    strategy:
      matrix:
        python: ["3.11", "3.12", "3.13"]
    steps:
      - run: pip install -e ".[dev]"
      - run: ruff check src tests
      - run: ruff format --check src tests
      - run: pytest # fails below 90% coverage (see pyproject.toml)

  terraform:
    steps:
      - run: terraform fmt -check -recursive
      - run: terraform init -backend=false
      - run: terraform validate

  docker:
    needs: test
    steps:
      - run: docker build -t trade-recon:${{ github.sha }} .
```

(abbreviated)

- **Lint and format first.** `ruff` with the `E`, `F`, `I`, `B` and `UP` rule sets catches style problems, unused imports, likely bugs and outdated syntax in seconds.
- **Three Python versions.** The project declares `requires-python = ">=3.11"`; the matrix proves it.
- **Infrastructure is checked too.** Terraform is formatted and validated without touching any AWS account (`-backend=false`).
- **The image is built only if the tests pass**, tagged with the commit SHA. The image is not pushed anywhere by CI; deployment is a separate step (part 5).

## Takeaways

- Write tests that state the rules, including the exact output an operator sees.
- Protect invariants (nothing lost, nothing double-counted) explicitly.
- Test security controls by attacking them, and document their limits.
- Treat coverage as a floor that is enforced, not a trophy.

In part 5: the AWS infrastructure in Terraform, and an honest list of what it would still take to run it.
