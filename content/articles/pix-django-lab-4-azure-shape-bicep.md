---
title: "pix-django-lab, part 4: the Azure shape: Service Bus, Azure SQL and Bicep"
slug: pix-django-lab-4-azure-shape-bicep
date: 2026-12-23
summary: "Declaring the whole lab in Bicep — and being honest about running PostgreSQL locally against SQL Server in the cloud."
series: pix-django-lab
part: 4
repo: https://github.com/narditech/pix-django-lab
---

# The Azure shape: Service Bus, Azure SQL and Bicep

A lab that only runs on my laptop proves less than it claims. So this one declares its Azure shape in Bicep — no portal clicking, no "it works because I configured it once in March." Honest scope up front: when I first published this article, the template had only been compiled. Since then I have deployed it to a real Azure subscription, tested the lab end to end and deleted it the same day. The results are [further down](#one-day-on-azure).

## What gets declared

The Bicep template describes a deliberately small topology. The Django API and the outbox publisher run as two Container Apps from the same image with different entrypoint arguments — the API with external ingress, scaling 1–3 replicas; the publisher with no ingress, exactly one replica. Azure SQL (S0) holds accounts, payments and the outbox; a Service Bus namespace carries the `pix-payment-events` queue with duplicate detection on; Key Vault holds the Service Bus connection string and the SQL password as secrets; and one user-assigned managed identity ties it together with AcrPull, Key Vault Secrets User and Service Bus Data Sender roles. A container registry and Log Analytics complete the picture. Parameters carry what changes per environment — prefix, region, image, SQL admin login.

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
</style><svg viewBox="0 0 760 300" role="img" aria-label="Azure topology declared in Bicep: Django API and publisher Container Apps, Azure SQL, Service Bus, Key Vault, managed identity"><defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="10" y="110" width="130" height="80" rx="10"/><text class="t" x="75" y="145">React + TS</text><text class="s" x="75" y="167">Bank · Alice · Bob · Log</text>
<rect class="box" x="215" y="60" width="170" height="70" rx="10"/><text class="t" x="300" y="90">Django + DRF API</text><text class="s" x="300" y="112">Container App · 1–3 replicas</text>
<rect class="box" x="215" y="175" width="170" height="70" rx="10"/><text class="t" x="300" y="205">Outbox publisher</text><text class="s" x="300" y="227">same image, no ingress</text>
<rect class="box" x="465" y="60" width="150" height="70" rx="10"/><text class="t" x="540" y="90">Azure SQL</text><text class="s" x="540" y="112">system of record</text>
<rect class="box" x="465" y="175" width="150" height="70" rx="10"/><text class="t" x="540" y="205">Service Bus</text><text class="s" x="540" y="227">pix-payment-events</text>
<rect class="box" x="650" y="110" width="100" height="80" rx="10"/><text class="t" x="700" y="140">Key Vault</text><text class="s" x="700" y="162">+ managed</text><text class="s" x="700" y="180">identity</text>
<path class="arr" d="M140 140 H210"/><path class="arr" d="M385 95 H460"/><path class="arr" d="M385 210 H460"/>
<path class="dash" d="M300 175 V135"/><text class="s" x="345" y="158">drains outbox</text>
<text class="lbl" x="380" y="282">Declared in Bicep, deployed and tested once — the front-end hosting is not in the template</text>
</svg><figcaption>The Azure shape of the lab, declared end to end in one Bicep template.</figcaption></figure>

Two choices deserve emphasis. First, identity where it counts: the managed identity pulls the image from the registry, reads secrets from Key Vault and already holds the Service Bus Data Sender role, so moving the broker call to identity-based auth is a code-path change, not a redesign. The lab still passes the Service Bus connection string through a Key Vault secret, because that is the path the demo code exercises — and the template's comments say so. Second, the demo-only endpoints (reset, manual outbox drain) are switched off in the template with `DEMO_ENDPOINTS_ENABLED=0`: what is convenient locally must not exist in the cloud shape.

## The PostgreSQL / SQL Server honesty

Locally, the lab runs PostgreSQL. In the Azure shape, it runs Azure SQL — SQL Server. That split is convenient and common, and it is also a risk I want to name rather than hide: two database engines means two dialects, and "works on my machine" can quietly stop meaning "works in the cloud."

The design contains the risk by keeping the correctness core portable: unique constraints, `atomic()` transactions, `select_for_update()`, `DecimalField` — Django's ORM generates the right locking syntax per backend, and the outbox claim only adds `skip_locked` where the backend supports it. What I avoided matters as much: no PostgreSQL-only features in the money path — no partial indexes with exotic predicates, no `LISTEN/NOTIFY` cleverness — however tempting.

And the limit, stated plainly: CI runs the tests on SQLite and PostgreSQL, not on SQL Server. A guarantee verified on a different engine than production is weaker evidence. So I also ran the suite once against Azure SQL, and it passed. That is one run on one day, not a check on every change.

**Update, December 25, 2026:** when this article was published, `main` had no CI workflow. [Pull request #4](https://github.com/narditech/pix-django-lab/pull/4) added one that runs on every pull request and every push to `main`: the SQLite test suite, the React front-end build, the test suite inside the container image against PostgreSQL, and a check that the SQL Server driver loads. CI still does not exercise Azure SQL directly.

**Update, December 25, 2026:** the first version of this template passed a SQL connection string that nothing in the backend read. This article called the swap a documented step, but it did not say what would happen without it: the API and the publisher would each have fallen back to a SQLite file inside their own container, and accepted payments would have disappeared with it. [Pull request #3](https://github.com/narditech/pix-django-lab/pull/3) connects the two. A test now compares the template with the settings, and a container with no database configured refuses to start.

## One day on Azure

**Update, December 25, 2026:** after that fix, I deployed the template to a real Azure subscription, without changing it, and tested the lab there. First came the test suite, against Azure SQL:

<figure class="dgm"><img src="/images/pix-azure-sql-tests.png" width="955" height="743" loading="lazy" alt="Terminal output: the 33 tests of the lab, each marked PASSED, and the last line, 33 passed in 217.55s"/><figcaption>The 33 tests of the lab against Azure SQL, from Azure Cloud Shell.</figcaption></figure>

Then I sent payments to the public address of the API:

```text
1) pay 30.00              -> 201
2) same key, same body    -> 200
3) same key, other amount -> 422
4) more than the balance  -> 422
5) 8 copies of one 10.00 payment at the same time:
   201, then 200 seven times

payments stored: 2
messages in the Service Bus queue: 2
```

Alice went from 100.00 to 60.00 and Bob from 0.00 to 40.00. Then I restarted the API container and sent the first payment once more. The answer was `200`, and the balances were the same. Before the fix, that restart would have erased them.

Not everything went well. My student subscription could not create a SQL server in four of the five regions I tried. It also could not use `az acr build`, so I built the image with Kaniko, in a temporary container. And one run of the concurrency tests failed, right after I had interrupted another run on the same database. Rows left behind are the probable cause, but I did not confirm it. Every run after that passed, sixteen in all.

At the end I deleted everything. This is a proof of concept, and keeping it online would cost money without proving anything new. I did not test load, a Service Bus outage, several publisher replicas, private networking or the front-end. The logs and the other screenshots are [in the repository](https://github.com/narditech/pix-django-lab/tree/main/docs/azure-validation-2026-12-25).

**Update, December 27, 2026:** two days later, I ran the same lab on Oracle Cloud. [Part 7](/articles/pix-django-lab-7-oracle-cloud-what-changed/) shows what had to change.

## Why bother, for a lab?

Because infrastructure declared as code is part of the production shape. Bicep makes the topology reviewable, repeatable and disposable — spin it up, break it, delete the resource group, redeploy. A payments design that only exists in a README is a hypothesis. One declared as a template, with identity instead of pasted secrets and its database dialect differences named, is closer to evidence — with the remaining distance named too.

*Next: a React front-end that shows the mechanism — one key per intention, and replays you can see.*
