---
title: "markets-trade-verify, part 2: a tolerance is a business decision"
slug: markets-trade-verify-2-tolerances-are-a-decision
date: 2027-01-24
summary: "How much difference still counts as agreement? The answer lives in configuration, is stored with every result, and means something different for each product."
series: markets-trade-verify
part: 2
repo: https://github.com/narditech/markets-trade-verify
---

## Close enough

Two systems rarely produce the same number to the last digit. One rounds a notional to cents, the other to units. One quotes four decimals, the other eight. Comparing for equality would turn rounding into breaks. Accepting too much would hide real ones.

The tolerance is where that line sits, and it belongs to the business. So in [markets-trade-verify](https://github.com/narditech/markets-trade-verify) it is configuration, and the matcher receives it as an argument:

```csharp
public static MatchTolerances Default { get; } = new(0.0001m, 1.00m, 0m, 0, 0, 0);
```

In words: 0.0001 on price, 1.00 on notional, no relative band on notional, and zero days on the trade, value and maturity dates. The constructor refuses negative values, and it refuses a relative tolerance above 1. That last check exists because the value is a fraction. Someone who types `5` meaning five percent would otherwise accept a notional five times off.

## Two bands for notional

One unit of difference on a notional of 25 million is noise. The same unit on a small trade may not be. The matcher accepts whichever is larger, the absolute amount or the relative band:

```csharp
var difference = Math.Abs(booked - confirmed);
var relativeBand = Math.Abs(booked) * tolerances.NotionalRelativeTolerance;
var allowed = Math.Max(tolerances.NotionalAbsoluteTolerance, relativeBand);
return difference <= allowed;
```

The band is a fraction of the booked amount, not of the confirmed one. With a relative tolerance, the choice of base matters a little, so it has to be fixed: the desk's own book is the reference.

The comparison is `<=`, so a difference exactly at the limit matches. The tests pin the boundary on both sides, because "within 0.0001" is a sentence two people can read differently. All amounts are `decimal`. With binary floating point, `1.0851 - 1.0850` is not exactly `0.0001`, and a boundary test would pass or fail by accident.

## The same number on five products

Here is the weak point. The price tolerance is one absolute value for every product, and "price" means something different in each of them. In the sample data:

- **FX spot** at 1.0852: 0.0001 is one pip, a sensible limit.
- **Bond** at 98.125: 0.0001 is a tiny fraction of a point, practically an equality check.
- **Option** with a premium of 0.0125: 0.0001 is 0.8% of the premium.
- **Swap** with a fixed rate of 0.0310: 0.0001 is one basis point.

On that swap, with a notional of 25 million, one basis point is 2,500 dollars a year. The matcher would call the two sides equal. Whether that is acceptable is a question for whoever owns the risk, and today the lab cannot even express a different answer per product.

I would fix it by making the tolerance a table keyed by product, and probably by counterparty later. The matcher would not change, since it already receives the tolerances as an argument. What changes is who chooses the set. I left the single value in place and documented it, because it shows the problem better than a finished table would.

## Keep the ruler with the measurement

Suppose a trade matched in March with a tolerance of 0.0001, and in June someone tightens it. Was the March result wrong? You can only answer if you know what limit was applied then.

So every match result stores the tolerances it used, next to the outcome and the time:

```csharp
PriceAbsoluteTolerance = tolerances.PriceAbsoluteTolerance,
NotionalAbsoluteTolerance = tolerances.NotionalAbsoluteTolerance,
NotionalRelativeTolerance = tolerances.NotionalRelativeTolerance,
```

Changing the configuration does not rewrite history. An old match still says which rule it passed.

## Dates get no slack by default

The date tolerances exist, and all three default to zero. A value date that is one day off moves cash on a different day, which is exactly what this check is for. Someone may have a good reason to allow a day for a specific flow. Then it should be a line in the configuration that a person wrote, not a default nobody noticed.

One case is stricter than a tolerance. If one side has a maturity date and the other does not, it is a break, whatever the number of days allowed. There is no distance between a date and nothing.

Next: part 3, what happens to a trade after the verdict.
