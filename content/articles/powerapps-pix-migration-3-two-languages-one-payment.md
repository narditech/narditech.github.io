---
title: "powerapps-pix-migration-lab, part 3: one payment, two languages, on Azure"
slug: powerapps-pix-migration-3-two-languages-one-payment
date: 2026-12-27
summary: "The lab promised one payment contract in Python and in C#. Running both on one Azure SQL database showed where the two did not agree."
series: powerapps-pix-migration-lab
part: 3
repo: https://github.com/narditech/powerapps-pix-migration-lab
---

# One payment, two languages, on Azure

[Part 1](/articles/powerapps-pix-migration-1-front-door-not-ledger/) says that Power Apps should be the front door, and that the rules that move money should stay in an engineered service, "Django, or Azure Functions in Python or C#". For the two functions, the repository had only a sketch. The Python entry point was commented out, the C# transaction was pseudocode, and I had never compiled the C# file.

So I finished both, put them on one database and ran them on Azure. The payment rules held. The two sketches did not agree with each other, and I only saw it because I tested them together.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .accent{fill:none;stroke:var(--copper);stroke-width:1.6}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 290" role="img" aria-label="The same payment request reaches a Python function and a C# function; both use one Azure SQL database, where a unique key decides"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="95" width="170" height="100" rx="10"/><text class="t" x="95" y="135">One payment</text><text class="s" x="95" y="157">one Idempotency-Key</text><text class="s" x="95" y="175">same JSON body</text>
<rect class="box" x="290" y="25" width="180" height="90" rx="10"/><text class="t" x="380" y="62">Python function</text><text class="s" x="380" y="84">Python 3.12, pyodbc</text>
<rect class="box" x="290" y="175" width="180" height="90" rx="10"/><text class="t" x="380" y="212">C# function</text><text class="s" x="380" y="234">.NET 10, SqlClient</text>
<rect class="accent" x="566" y="85" width="184" height="120" rx="10"/><text class="t" x="658" y="122">Azure SQL</text><text class="s" x="658" y="144">accounts, payments, outbox</text><text class="lbl" x="658" y="170">UNIQUE key</text><text class="lbl" x="658" y="187">has the last word</text>
<path class="arr" d="M180 130 C230 120 240 80 285 72"/><path class="arr" d="M180 160 C230 170 240 210 285 218"/><path class="arr" d="M470 70 C520 78 526 110 561 122"/><path class="arr" d="M470 220 C520 212 526 180 561 168"/>
</svg><figcaption>Two implementations of one contract. A payment made through one has to be recognized by the other.</figcaption></figure>

## Two answers to the same payment

The API stores a fingerprint of every payment: a hash of the payer, the payee, the amount and the description. When a key comes back with the same fingerprint, it is a retry, and the API returns the original payment. When the fingerprint is different, the key was reused for something else, and the answer is `422`.

Both languages built that hash the same way, or so I thought: write the four fields as JSON, in alphabetical order, and take the SHA-256. For the description "lunch", the two hashes were equal. For "Almoço de domingo", they were not.

```text
Python   {"amount":"12.34","description":"Almo\u00e7o de domingo", ...}
C#       {"amount":"12.34","description":"Almo\u00E7o de domingo", ...}
```

Both lines are valid JSON for the same text. Python writes the escape in lowercase and .NET writes it in uppercase. .NET also escapes `&`, `+`, `<` and the quotation marks, and Python leaves most of them alone. A hash does not care that the meaning is the same.

In a migration, this is how it would hurt. A payment goes out through the old service, the response is lost, and the retry reaches the new one. The new service finds the key, compares the fingerprints and answers that the key was already used for another payment. No money moves twice, but a correct retry is refused, and only when the description has an accent, an ampersand or something else that the two languages escape in their own way.

The C# version now writes the string exactly as Python does. More useful than the fix is a file, [shared_vectors.json](https://github.com/narditech/powerapps-pix-migration-lab/blob/main/tests/shared_vectors.json), with amounts, descriptions and the expected answer for each. The tests of both languages read it.

## What is an amount?

The same file settled a second disagreement. The API takes amounts as strings, so that they never pass through a floating-point number. But each language had its own idea of which strings are amounts:

- Python accepted `"1e1"` as 10.00, `"1_0"` as 10.00, and `" 12.34 "` with the spaces.
- C# accepted a value with more than 12 digits before the dot, which the database column cannot hold.

Neither is a bug in the language. `Decimal` and `decimal.TryParse` are doing their job, which is to read numbers, and an amount in a payment is something narrower. Both sides now accept digits, a dot and at most two decimal places.

## The header that was never there

The commented Python entry point had one more surprise. It turned the request headers into a dictionary and looked for `Idempotency-Key`. The Azure Functions library stores header names in lowercase, and the conversion to a plain dictionary loses the lookup that ignores case. The key would never have been found, and every payment would have been refused with a `400`.

No test covered it, because the tests stopped at the rules under the entry point. It was the first thing I would have hit in a real deployment, and it had been in the repository from the start.

## One day on Azure

A Bicep template creates the database, the two function apps and a managed identity. Both functions sign in to Azure SQL with that identity. The server accepts no password, so there was none to store.

First, each function passed the same checks on its own: a new payment, a retry, a reused key, a payment above the balance, and eight copies of one payment at the same time. Then they worked on the same data:

<figure class="dgm"><img src="/images/powerapps-azure-two-languages.png" width="820" height="250" style="display:block;margin:0 auto" loading="lazy" alt="Terminal output: a payment made in Python is recognized by C# and the other way around, eight copies sent to both functions create one payment, 40 payments in both directions all succeed, and both functions read the same balances"/><figcaption>201 is a new payment, 200 is the original one returned again, and 422 is a key reused with another amount.</figcaption></figure>

The eight copies went four to each function, all at once. One of them created the payment, and the other seven got it back. No lock inside a process can do that, because the two functions share no process and no language. They share a table with a `UNIQUE` constraint on the key.

The 40 payments went from Alice to Bob and from Bob to Alice at the same time. Two transactions that lock the same two accounts in opposite order can block each other, so both functions always lock the accounts in alphabetical order, whoever is paying.

Then I restarted both functions and sent three of the payments again, to each one. The answer was `200` every time, and the balances did not change.

## What is still missing

The first deployment of the Python function hung for about three minutes before it sent the code. I stopped it, ran the same command again, and it worked. I did not find the cause.

I deleted everything on the same day. The [logs and screenshots](https://github.com/narditech/powerapps-pix-migration-lab/tree/main/docs/azure-validation-2026-12-27) are in the repository, with the list of what I did not test: load, a database outage and private networking.

There are also gaps in the design. The functions check a function key, not the user, so they do not know who may pay from which account. They write the outbox event in the same transaction as the payment, but nothing here publishes it. And the identity they use is the administrator of the database, which is fine for a lab that creates its own tables and wrong for anything else.

The front door does not exist yet either. The four Power Apps screens, the connector and the flow are still a blueprint. What changed is that the service they are meant to call is no longer one.

## If you are moving a service to another language

Part 2 suggests a parallel run whenever money is involved. This lab gave me a more precise version of that advice: before the two versions share a database, make them share a file of inputs and expected answers. Put accents in it, and numbers that are almost amounts.

"Lunch" and 12.34 gave the same answer on both sides. The differences were all in what people really type.

*The code is public: [github.com/narditech/powerapps-pix-migration-lab](https://github.com/narditech/powerapps-pix-migration-lab).*
