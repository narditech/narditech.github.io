---
title: "pix-django-lab, part 7: the same lab on Oracle Cloud: what had to change"
slug: pix-django-lab-7-oracle-cloud-what-changed
date: 2026-12-27
summary: "I moved the Pix lab to another database and another queue. The code that moves money did not change. The code around it did."
series: pix-django-lab
part: 7
repo: https://github.com/narditech/pix-django-lab
---

# The same lab on Oracle Cloud: what had to change

In [part 4](/articles/pix-django-lab-4-azure-shape-bicep/#the-postgresql-sql-server-honesty), I said that the correctness core of this lab is portable: unique constraints, `atomic()`, `select_for_update()` and `Decimal`. The proof I had was PostgreSQL on my side and Azure SQL in the cloud. Two days after the Azure run, I gave that claim a harder test and took the same lab to Oracle Cloud Infrastructure (OCI), with another database and another queue.

The code that moves money did not change. The code that publishes events did, and so did the way the containers start.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .accent{fill:none;stroke:var(--copper);stroke-width:1.6}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ah)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ah)}
</style><svg viewBox="0 0 760 330" role="img" aria-label="The same lab on Azure and on Oracle Cloud: the payment code is unchanged; the outbox claim, the queue transport and the container start-up changed"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<text class="lbl" x="105" y="24">Azure</text><text class="lbl" x="380" y="24">The lab</text><text class="lbl" x="655" y="24">Oracle Cloud</text>
<rect class="box" x="10" y="40" width="190" height="70" rx="10"/><text class="t" x="105" y="70">Azure SQL</text><text class="s" x="105" y="92">via mssql-django</text>
<rect class="box" x="10" y="130" width="190" height="70" rx="10"/><text class="t" x="105" y="160">Service Bus</text><text class="s" x="105" y="182">duplicate detection</text>
<rect class="box" x="10" y="220" width="190" height="70" rx="10"/><text class="t" x="105" y="250">Container Apps</text><text class="s" x="105" y="272">API and publisher</text>
<rect class="accent" x="265" y="40" width="230" height="70" rx="10"/><text class="t" x="380" y="70">Payment code</text><text class="lbl" x="380" y="92">models, services, API: no change</text>
<rect class="box" x="265" y="130" width="230" height="70" rx="10"/><text class="t" x="380" y="160">Outbox publisher</text><text class="s" x="380" y="182">new claim query, new transport</text>
<rect class="box" x="265" y="220" width="230" height="70" rx="10"/><text class="t" x="380" y="250">Container start-up</text><text class="s" x="380" y="272">only the API runs the migrations</text>
<rect class="box" x="560" y="40" width="190" height="70" rx="10"/><text class="t" x="655" y="70">Autonomous DB</text><text class="s" x="655" y="92">Django's own backend</text>
<rect class="box" x="560" y="130" width="190" height="70" rx="10"/><text class="t" x="655" y="160">OCI Queue</text><text class="s" x="655" y="182">FIFO, deduplication id</text>
<rect class="box" x="560" y="220" width="190" height="70" rx="10"/><text class="t" x="655" y="250">Container Instances</text><text class="s" x="655" y="272">API and publisher</text>
<path class="dash" d="M265 75 H205"/><path class="dash" d="M265 165 H205"/><path class="dash" d="M265 255 H205"/>
<path class="arr" d="M495 75 H555"/><path class="arr" d="M495 165 H555"/><path class="arr" d="M495 255 H555"/>
<text class="s" x="380" y="318">The Azure template and its code path stayed as they were</text>
</svg><figcaption>What each cloud provides, and what the lab had to change to run on the second one.</figcaption></figure>

## Before the cloud, a local database

I started with the test suite and an Oracle Database in a local container, because a failure there takes seconds and costs nothing. Django has its own Oracle backend, and the Python driver can connect without installing an Oracle client, so pointing the lab at Oracle took a few lines of settings.

On the first run, every payment test passed, including the one that sends eight copies of a payment at once and expects a single commit. The publisher did not finish even one pass:

```text
django.db.utils.NotSupportedError: LIMIT/OFFSET is not supported
with select_for_update on this database backend.
```

## The query that needed a limit

The publisher from [part 3](/articles/pix-django-lab-3-transactional-outbox-service-bus/) claims its work with one query: the oldest pending events, up to a batch size, locked with `SKIP LOCKED` so that parallel publishers take different rows. Django does not support a row limit together with `SELECT ... FOR UPDATE` on Oracle, so it raises the error before the query reaches the database.

I had already protected this query against differences between databases. The code asked whether the backend supports `SKIP LOCKED`, and Oracle does. It never asked about the limit, because neither PostgreSQL nor Azure SQL had complained about it.

On Oracle, the claim now takes two steps:

```python
candidates = list(pending.values_list("pk", flat=True)[:limit])
events = list(
    pending.filter(pk__in=candidates).select_for_update(skip_locked=True)
)
```

The first query picks the oldest candidates without locking them. The second one locks them. Between the two, another publisher can claim the same rows, so the second query applies the original filters again, now under the lock. A row that somebody else claimed no longer matches, and it drops out.

This has a cost. Two publishers that start together see the same candidates, so one of them can leave with a short batch, or an empty one, and pick up the rest on its next pass. No event is lost, and the two do not take the same one. A new test puts two publishers on a backlog of 40 events, in batches of five, and checks that every event goes out exactly once. The query for the other databases did not change.

## Two containers, one schema

The API and the publisher start from the same image, and until now both ran the migrations when they started. PostgreSQL can roll back a migration that fails halfway. Oracle commits every schema change as it runs, so two containers migrating at the same moment could leave half a migration behind.

I did not wait to see that happen. With `RUN_MIGRATIONS=0`, the publisher now waits until the API has finished migrating. In the cloud, it started one second after the API.

## Deduplication comes with an order

In part 3, the publisher sends the id of the outbox event as the message id, so that the broker can drop repeats. On Service Bus, duplicate detection is an option of the queue. On OCI Queue, I got it from the FIFO type, and it works inside one channel of the queue. Every event therefore has to go to the same channel, and a FIFO channel delivers one batch at a time.

That is enough for this lab. With more traffic, I would spread the accounts over a few channels, and give up a single order for the whole queue.

One thing got simpler. On Azure, the lab still sends with a connection string. On OCI, the container signs its requests with its own identity, and a policy allows it to push to this queue only.

## One day on Oracle Cloud

A Terraform template creates the network, the database, the queue, the registry, the containers and an API gateway, which is the only public entry. The database was an Autonomous Database from the Always Free tier. First came the test suite, in a container next to the API:

<figure class="dgm"><img src="/images/pix-oracle-tests.png" width="630" height="552" style="display:block;margin:0 auto" loading="lazy" alt="Terminal output: the end of the test run, with the line 37 passed, 2 skipped in 11.63s, and ten more runs, each with 3 passed"/><figcaption>The end of the test run against Autonomous Database, then ten runs in a row of the three concurrency tests.</figcaption></figure>

The two skipped tests compare the infrastructure templates with the settings, and those templates are not copied into the image. They run in CI.

Then I sent the same payments as on Azure to the public address of the API, with one check more at the end:

```text
1) pay 30.00              -> 201
2) same key, same body    -> 200
3) same key, other amount -> 422
4) more than the balance  -> 422
5) 8 copies of one 10.00 payment at the same time:
   one 201, seven 200

payments stored: 2
messages in the queue: 2

6) the newest event sent to the queue again -> 200
messages in the queue: 2
```

The last check repeats what a publisher does when it crashes after sending an event and before marking it as sent. The queue accepted the second copy and did not store it. After that I restarted the API and sent the first payment once more. The answer was `200`, and the balances were the same.

## What went wrong, and what is still missing

I built the first image for Arm, and the Vinhedo region had no Arm capacity left for containers, so I built it again for amd64. The first version of the Terraform provider that I used could not create a FIFO queue, and a newer one could. And the logs of a container instance can only be read while it is running: my first test run passed, stopped and took its log with it. I ran the suite again in a container that stays up for a while after the tests.

In some points this deployment is weaker than the one on Azure. The database password is an environment variable of the containers, not a secret in a vault, and the application connects as the administrator of the database. Each container instance is a single machine, with no replicas. The [README of the template](https://github.com/narditech/pix-django-lab/tree/main/infra/oci) lists what I would change before real use.

I deleted everything on the same day. I did not test load, a queue outage, several deployed publishers, the dead letter queue or the front-end. It was one run on one day. What stays is in CI: every pull request and every push to `main` now runs the suite against Oracle Database as well, in a container. SQL Server still has no such check. The logs and the other screenshots are [in the repository](https://github.com/narditech/pix-django-lab/tree/main/docs/oci-validation-2026-12-27).

## What portable turned out to mean

The payment code moved without a change because it asks little of the database: a unique constraint, a transaction, a row lock and exact decimals. The code around it asked for more: a lock with a row limit, a schema change that can be undone, a queue that drops repeats without asking for an order. I had not written those down as assumptions, because the first databases and the first queue never made me notice them.

So I now read "it is portable" as a claim about the databases that have been tested, and nothing more. If you need yours to be portable, run the test suite against one more database than you plan to use. For this lab, that run took less than a minute, and it found in the publisher what two databases had not shown.

*The code is public: [github.com/narditech/pix-django-lab](https://github.com/narditech/pix-django-lab). The changes described here are in [pull request #6](https://github.com/narditech/pix-django-lab/pull/6).*
