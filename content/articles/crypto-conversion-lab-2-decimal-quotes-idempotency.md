---
title: "crypto-conversion-lab, part 2: Decimal quotes and idempotent execution"
slug: crypto-conversion-lab-2-decimal-quotes-idempotency
date: 2027-01-04
summary: "Money math with Decimal and rounding down, a quote modeled as a pending order, and Idempotency-Key replay that makes agent retries safe."
series: crypto-conversion-lab
part: 2
repo: https://github.com/narditech/crypto-conversion-lab
---

## Floats do not touch money

Part 1 set the stance: the agent is an untrusted caller, and the desk decides. This part is about the desk's arithmetic. The first rule is that binary floats never represent an amount. Balances and order amounts are stored in SQLite as `TEXT`, parsed into Python `Decimal` for every computation, and serialized back as strings in API responses. An agent reading `"amount_out": "0.01025773"` gets exactly the number the desk computed, with no float round-trip in between.

Each asset has a fixed scale — BTC and ETH at 8 decimal places, USDT at 6, USD and BRL at 2:

```python
ASSET_SCALE = {"BTC": 8, "ETH": 8, "USDT": 6, "USD": 2, "BRL": 2}

def quantize(amount: Decimal, asset: str) -> Decimal:
    """Round *down* to the asset's scale: the desk never creates money."""
    return amount.quantize(Decimal(1).scaleb(-ASSET_SCALE[asset]),
                           rounding=ROUND_DOWN)
```

Rounding is always `ROUND_DOWN`, never banker's rounding or half-up. When a conversion produces more precision than the destination asset supports, the remainder is truncated, not rounded up. That is a deliberate, conservative choice: the desk would rather keep a fraction of a satoshi of dust than mint value out of rounding. It also makes results deterministic and easy to reason about in a client conversation — the client always receives at most the exact computed amount, never a hair more.

The input side is quantized too. If an agent requests an amount below the source asset's precision, quantization yields zero and the quote is rejected with 422 `amount below asset precision`, instead of creating a meaningless order. The output side has the same guard: a quote that would round down to zero is refused with 422, because executing it would take the client's asset for nothing.

## A quote is a pending order

There is no separate quote object that later "becomes" an order. `POST /quotes` creates an order row in `pending` status with the rate, fee, input amount, and output amount already computed and stored, plus an expiry timestamp (60 seconds by default, 300 at most). The comment in the code says it plainly: a quote *is* a pending order — rate locked, expiry set.

```python
gross = amount_in * rate
amount_out = quantize(
    gross * (Decimal(1) - Decimal(fee_bps) / Decimal(10_000)), dst["asset"])
```

The fee is expressed in basis points — 25 bps by default — and deducted from the gross output before quantization. Because `amount_out` is computed once, at quote time, and stored as text, execution later moves exactly those stored amounts. Nothing is recomputed at execute time, so a price adjustment between quote and execution cannot change what the client agreed to. That is the auditability property a client actually cares about: the number they saw is the number that settles.

Two honest details. First, quoting does not check the source balance; insufficient funds are detected at execution, which returns 422. A quote is a price commitment, not a funds reservation. Second, expiry is enforced at execution: executing after `expires_at` flips the order to `expired` and returns 409 `quote expired`. An agent that dawdles cannot execute a stale price.

## Retries are normal; double execution is not

Agents retry. Networks time out, tool calls get re-issued, and the caller often cannot tell whether the first attempt landed. For a read, that is harmless. For execution — the call that moves balances — a blind retry must not move money twice.

So `POST /orders/{id}/execute` accepts an `Idempotency-Key` header. The first successful execution stores the key, a SHA-256 hash of the payload, and the full response, scoped per user. A retry with the same key and the same payload returns the stored response verbatim, without touching balances again. The same key with a different payload is a 409:

```python
if seen["payload_hash"] != payload_hash:
    raise HTTPException(409, "idempotency key reused with different payload")
return json.loads(seen["response"])
```

That distinction matters. Replay-with-same-payload is the safe retry case; key-reuse-with-different-payload is a bug or an attack, and it should be loud, not silently applied to a different order. Scoping keys per user also means one client's key can never collide with or probe another's.

Idempotency is only one of three stacked guardrails on execution. The endpoint also runs inside `BEGIN IMMEDIATE`, which serializes writers in SQLite, and flips the status with a compare-and-swap — `UPDATE orders SET status='executed' WHERE id=? AND status='pending'` — checking that exactly one row changed. Even without an idempotency key, a second execute finds a non-pending order and gets a 409. Part 4 shows the race scenarios that exercise this.

## The takeaway

None of this is exotic. `Decimal`, rounding down, storing the agreed amounts, expiring quotes, and idempotency keys are standard desk engineering. The point of the lab is that these are precisely the properties that make an agent safe to deploy: the agent can ask twice, ask late, or ask with too many decimal places, and the worst outcome is a clean error — never a wrong amount.

Next: part 3, lazy global offsets — shifting every price in O(1) without rewriting a single issued quote.
