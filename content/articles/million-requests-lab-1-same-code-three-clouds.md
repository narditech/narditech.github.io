---
title: "million-requests-lab, part 1: the same million requests on AWS, Azure and Google Cloud"
slug: million-requests-lab-1-same-code-three-clouds
date: 2027-01-05
summary: "One Go service, three clouds, and a million requests on each in about four minutes. Nothing was lost in any of them. The waiting was very different, and one account limit was enough to turn the comparison around."
series: million-requests-lab
part: 1
repo: https://github.com/narditech/million-requests-lab
---

People who work with cloud compare providers all the time. I am not sure that many developers do, at least not with their own code. It is easy to know one provider well and the others from their pricing pages.

So I wrote one small service in Go and ran it on AWS, Azure and Google Cloud, each time on the provider's own compute, queue and database. Each cloud took 10,000 requests, then 100,000, then a million in about four minutes.

| One million requests | AWS | Azure | Google Cloud |
|---|---:|---:|---:|
| Events lost or stored twice | 0 | 0 | 0 |
| Typical answer from the API | 15.7 ms | 12.3 s | 18.4 ms |
| Typical time until the event was stored | 0.4 s | 7.4 min | 8.9 s |

It looks like a ranking, and it is not one. The Azure column is what one small reserved queue unit and a serverless database did with a load that was too big for them, and I picked both. With 10,000 requests, earlier that day, the picture was the opposite: Azure stored a typical event in 0.057 seconds and AWS needed 13.4. The cause was one limit on a new AWS account. With the limit raised, the same code took 0.039 seconds.

That is what I took from this lab. The first line of the table is about the design of the software, and it was the same everywhere. The other two are mostly about limits and sizes that somebody chose, and you only see them when you run your own code.

## A small system with a strict question

One million requests a day sounds like a lot. It is about 12 per second on average, and about 60 at a peak of five times the average. At 1 KB each, that is 1 GB a day. One API and one database handle it, and calling it big data would be wrong.

The hard version is different: the million arrives in four minutes, clients retry, some part of the system fails, and afterwards someone asks whether every accepted payment is in the database exactly once. The events, accounts and amounts here are fictional. The question is not.

<figure class="dgm"><style>
.dgm{margin:1.6rem 0;padding:1rem;border:1px solid var(--line);border-radius:10px;background:var(--card)}
.dgm svg{width:100%;height:auto;display:block}
.dgm figcaption{margin-top:.6rem;font-size:.85rem;color:var(--mut);text-align:center}
.dgm .box{fill:var(--paper2);stroke:var(--line);stroke-width:1.2}
.dgm .t{fill:var(--ink);font:600 15px system-ui,sans-serif;text-anchor:middle}
.dgm .s{fill:var(--mut);font:12px system-ui,sans-serif;text-anchor:middle}
.dgm .lbl{fill:var(--copper);font:600 12px system-ui,sans-serif;text-anchor:middle}
.dgm .arr{stroke:var(--copper);stroke-width:1.8;fill:none;marker-end:url(#ahm1)}
.dgm .dash{stroke:var(--faint);stroke-width:1.4;fill:none;stroke-dasharray:5 4;marker-end:url(#ahm1)}
</style><svg viewBox="0 0 760 285" role="img" aria-label="The load generator posts events to the API, the API puts them in a queue and answers 202, a worker writes one row per event id, and verify compares the accepted ids with the stored rows"><defs><marker id="ahm1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--copper)"/></marker></defs>
<rect class="box" x="8" y="40" width="126" height="84" rx="10"/><text class="t" x="71" y="74">loadgen</text><text class="s" x="71" y="94">fixed send times</text>
<rect class="box" x="182" y="40" width="96" height="84" rx="10"/><text class="t" x="230" y="74">API</text><text class="s" x="230" y="94">202 = promise</text>
<rect class="box" x="326" y="40" width="120" height="84" rx="10"/><text class="t" x="386" y="66">queue</text><text class="s" x="386" y="84">Redis · SQS</text><text class="s" x="386" y="99">Service Bus</text><text class="s" x="386" y="114">Pub/Sub</text>
<rect class="box" x="494" y="40" width="92" height="84" rx="10"/><text class="t" x="540" y="74">worker</text><text class="s" x="540" y="94">acks last</text>
<rect class="box" x="634" y="40" width="118" height="84" rx="10"/><text class="t" x="693" y="60">database</text><text class="s" x="693" y="76">PostgreSQL</text><text class="s" x="693" y="90">DynamoDB</text><text class="s" x="693" y="104">Cosmos DB</text><text class="s" x="693" y="118">Firestore</text>
<path class="arr" d="M134 82 H177"/><path class="arr" d="M278 82 H321"/><path class="arr" d="M446 82 H489"/><path class="arr" d="M586 82 H629"/>
<rect class="box" x="300" y="196" width="172" height="58" rx="10"/><text class="t" x="386" y="222">verify</text><text class="s" x="386" y="241">accepted = stored?</text>
<path class="dash" d="M71 124 V225 H295"/><path class="dash" d="M693 124 V225 H477"/>
<text class="lbl" x="180" y="215">ids answered with 202</text><text class="lbl" x="588" y="215">every row</text>
</svg><figcaption>The API, the worker, the generator and verify are the same everywhere. Only the queue and the database change.</figcaption></figure>

## Three rules that make the proof possible

**A 202 is a promise.** The API answers 202 only after the queue has the event. If it cannot promise, it answers with an error, and the client tries again.

**The queue delivers at least once.** The worker acknowledges a message after the row is written. If it dies between the two, the message comes back and is processed again.

**The event id is the primary key.** That makes the second delivery harmless. On Azure, the write is a plain create, and a conflict means that the work was already done:

```go
_, err = c.container.CreateItem(ctx, azcosmos.NewPartitionKeyString(e.ID), body, nil)
var res *azcore.ResponseError
if errors.As(err, &res) && res.StatusCode == http.StatusConflict {
	return false, nil
}
return err == nil, err
```

DynamoDB does the same with a conditional put, and Firestore with a create that fails if the document exists. No adapter is trusted because it looks right: each one passes the same contract test, in which the first delivery of every message fails on purpose, and concurrent copies of one batch must add up to one.

## Measuring without fooling myself

Many load tests wait for an answer before they send the next request. When the server stalls, the test stalls with it, sends less, and reports a good average for a bad minute.

This generator fixes the send time of each request in advance, and latency counts from that moment and not from when the request left:

```go
due := start.Add(time.Duration(float64(req) * interval))
time.Sleep(time.Until(due))
```

If the system freezes for ten seconds, every request that was due in those ten seconds shows the delay.

The other half is `verify`. It reads back every row and compares ids and amounts with the events that got a 202. A run passes only if nothing is missing, nothing is there twice and no amount is wrong. In every run, 2% of the requests are duplicates that I send on purpose.

## The million, on one machine

First, everything on one virtual machine with 4 vCPUs: generator, API, Redis, two workers and PostgreSQL. I ran it in two modes. In *queue* mode the API answers when the queue has the event. In *direct* mode it writes to the database before it answers.

| Scenario | Mode | Requests | Achieved per second | p50 | p99 | Max | Lost or repeated |
|---|---|---:|---:|---:|---:|---:|---:|
| The million | queue | 1,000,000 | 4,000 | 1.8 ms | 9.3 ms | 104 ms | 0 |
| The million | direct | 1,000,000 | 4,000 | 1.2 ms | 13.2 ms | 144 ms | 0 |
| Pushed to 8,000 per second | queue | 120,000 | 7,820 | 16.3 ms | 344 ms | 361 ms | 0 |
| Pushed to 8,000 per second | direct | 120,000 | 6,225 | 2,327 ms | 4,260 ms | 4,285 ms | 0 |
| Database frozen for 10 s | queue | 60,000 | 2,000 | 1.3 ms | 8.2 ms | 57 ms | 0 |
| Database frozen for 10 s | direct | 60,000 | 2,000 | 3.8 ms | 10,224 ms | 10,352 ms | 0 |

*One run per line. Latency counts from the moment the request was due.*

The queue did not make a healthy system meaningfully faster. At 4,000 per second, writing straight to PostgreSQL was just as good. The queue earned its place in two cases: past the limit of direct writes, and when the database stopped. With the database frozen for ten seconds, callers in direct mode waited up to ten seconds, and 506 attempts got a 503 before a retry was accepted. In queue mode callers noticed nothing, and the rows were written late.

That is the honest argument for a queue here. It buys time, and the price is that "accepted" and "stored" are now two different moments.

These numbers describe that machine and not a capacity. The generator competes with the server for the same four vCPUs.

## The same code in three clouds

| Part | AWS | Azure | Google Cloud |
|---|---|---|---|
| API | Lambda behind a function URL | Container Apps, 1 to 10 copies | Cloud Run, 1 to 10 copies |
| Queue | SQS | Service Bus, Premium for the larger runs | Pub/Sub |
| Worker | Lambda, started by the queue | Container Apps, 1 to 5 copies | Cloud Run worker pool, 1, 4 and 10 copies |
| Database | DynamoDB, on demand | Cosmos DB, serverless | Firestore |
| Load generator | a small EC2 machine | a Container Apps job | a Cloud Run job |
| Region | Ohio | Belgium Central | South Carolina |

The generator ran in the same region as the API. I only went up a size when the previous one had lost nothing. This is the million, sent at 4,000 requests per second, on the night of December 29 to 30, 2026:

| One million requests | AWS | Azure | Google Cloud |
|---|---:|---:|---:|
| Requests accepted | 1,000,000 | 1,000,000 | 1,000,000 |
| Unique events accepted and stored | 980,000 | 980,000 | 980,000 |
| Lost, stored twice or with a wrong amount | 0 | 0 | 0 |
| Achieved per second | 4,000 | 3,673 | 3,999 |
| API latency, p50 | 15.7 ms | 12.3 s | 18.4 ms |
| API latency, p99 | 32.5 ms | 22.5 s | 137 ms |
| From accepted to stored, p50 | 0.4 s | 7.4 min | 8.9 s |
| From accepted to stored, p99 | 2.1 s | 14.8 min | 61 s |
| Queue empty after the last request | 35 s | 14.9 min | 24 s |

*Latency counts from the moment the request was due.*

The first three lines are the same everywhere, and they are the ones this lab exists for. The others are about waiting. On AWS and on Google Cloud, the typical caller could not tell 80 requests per second from 4,000. On Azure every caller could. And in all three "accepted" was hiding a second wait, from half a second to several minutes, which no latency chart of the API shows. It is the first number I would ask for in a system like this.

## Where each one waited

**AWS waited for almost nothing, and failed a little.** Lambda went up to 484 copies of the API and 101 of the worker. DynamoDB refused some writes on the way: 61 batches of ten had a write that failed even after its own retries, 43 with an internal error of the service and 18 because the new table was at its limit. Those messages went back to the queue and were written about a minute later. The slowest event took 61.5 seconds. No caller saw an error, and the event id made the repetition harmless. This is the case the design is for, and I did not have to simulate it.

**Google Cloud waited for the workers.** Ten copies wrote about 3,600 events per second, from the first minute to the last, while 3,920 unique ones arrived. The difference is small, and it adds up: the queue grew during the whole run. No write failed. I fixed the number of copies before the run, so part of this is my choice. The run does not separate it from the speed of the database.

**Azure waited twice.** First at the door. The queue was one reserved unit, and its processor went to 82% and stayed there, while the copies of the API used less than half of theirs. That points to the queue. A typical answer took 99 ms instead of 10, the 512 connections of the generator were all busy, and it fell behind by 22 seconds. Then came the database. A serverless Cosmos DB container takes [5,000 request units per second](https://learn.microsoft.com/en-us/azure/cosmos-db/serverless-1tb), and a row costs five or more. It wrote 840 rows per second, with more than four times that arriving, and needed 15 minutes more to finish.

This run is also the best argument I have for counting from the moment a request was due. Counted from the moment it left, the p50 of the Azure run is 99 ms, which looks like a system that is a little slow. Counted from when it was due, it is 12.3 seconds. Both numbers are in the result file. The first one is what many tools would have shown me.

All three were still correct at the end. Being late and losing data are different problems, and it helps to have a check that can tell one from the other.

## Why this is not a ranking

- **The ceilings are choices.** A second unit in the Azure queue, a provisioned Cosmos DB, more copies of the Google worker or a lower limit on AWS could move the waiting lines of the table more than changing the cloud. I chose serverless and small because this is a lab that has to cost little.
- **I have seen one setting do that.** In my first 10,000 requests on AWS, the typical event took 13.4 seconds to be stored. The account was new and could run only 10 functions at a time, for the API and the worker together. I guessed that the limit was the cause, and asked for a higher one. With 1,000, the same code and the same load took 0.039 seconds. That day, Azure stored the same load with a typical delay of 0.057 seconds. Published at that moment, the table would have said that Azure was 200 times faster than AWS. An hour later, with the new limit, it would have said that AWS was a little faster.
- **One function answers one request. One container answers many.** The API needed 484 copies on one side and at most 10 on the others.
- **Regions, price lists and warm copies differ.** In the two container clouds one copy was always up. Service Bus in the larger runs was a reserved unit paid by the hour, and the other queues were paid by use.
- **It was one run of each size.** The rules I set for a comparison ask for three, at different hours.

What the runs do show is narrower, and still useful: the API, the worker logic, the generator and the checks did not change, only the queue and the database adapters did, and the same proof passed in all three.

## The start of a run is a test of its own

The smaller runs had a surprise too:

| API latency, p99 | AWS | Azure | Google Cloud |
|---|---:|---:|---:|
| 10,000 at 80 per second | 36 ms | 31 ms | 42 ms |
| 100,000 at 1,000 per second | 45 ms | 1,212 ms | 614 ms |
| 1,000,000 at 4,000 per second | 33 ms | 22,544 ms | 137 ms |

On Google Cloud the 100,000 were worse than the million, and on Azure 1% of them already took more than a second, at a quarter of the rate. That run lasted only 100 seconds, and it began with one copy of the API in both container clouds. My reading is that this is the price of going from one copy to several, spread over few requests. The runs do not prove it, and the next version should measure the start apart from the rest.

## Three results that were not what they looked like

**The adapter that passed and was slow.** The first run on Google Cloud lost nothing, and 5% of the events took more than 16 seconds to be stored, with 80 requests per second and an idle worker. My adapter asked Pub/Sub for messages in short calls, and some stayed in the service. With an open stream, 95% of the events were stored within 13 milliseconds. The contract test had passed both times, because it asked "did everything arrive?" and never "when?".

**The check that gave up.** On Azure, `verify` announced 595,545 lost events in the million. They were not lost, they were in the queue. It was my mistake: after a long pause the program checked its patience before it checked for progress. I waited for the queue to empty, ran it again on the same data, and every event was there. I also fixed the order and wrote the test that was missing. A false alarm is the better way to be wrong, but only if you go and look.

**The log that vanished.** In the first test on Azure the container ended before `tee` had written its file. The exit code was zero and the log was empty. I do not count a pass that I cannot read, so I fixed it and ran it again.

## What only the real accounts showed

Every version was tested on my side first, with emulators and the real images. The accounts still had something to say:

- **A new default.** Azure Container Apps environments now start in an express mode that has no jobs and no file shares.
- **An allowed region can still say no.** Of the five Azure regions open to the subscription, two had no room for a new Cosmos DB account that day, and a third refused the containers.
- **Created does not mean visible.** On Azure and on Google Cloud, a command that ran right after a creation said that the thing did not exist. A new Google project refused every region for about a minute.
- **The generator can be the slow part.** Before each run it checks that it can send twice the rate. That refused my first 100,000 on AWS, because it was counting the time to open 512 encrypted connections as if it were the server.

## If you compare clouds with your own code

This is the list I wish I had had before the first run:

1. **Read the account limits before the price list.** A new account can be the slowest part of the system.
2. **Count latency from the moment a request was due.** Otherwise a full system looks only a little slow.
3. **Measure from accepted to stored too.** With a queue in the middle, the API can look healthy while the data is minutes late.
4. **Write down the size of everything you reserved.** Without it, the numbers cannot be compared, not even with your own next run.
5. **Check correctness and speed apart.** Late and lost look the same until something compares every id.
6. **Delete it, and then check that it is gone.** The next section is about that.

## Leaving nothing behind

Each cloud has one script with `plan`, `up`, `load`, `down` and `check`. `plan` changes nothing and says what would be created. `down` deletes everything, and `check` then asks whether anything of the lab is left. It fails if it finds something, and also if it could not look, because "I could not check" is not the same as "it is clean".

## What is still open

- Three runs of each size, at different hours, as my own rules ask.
- The same million with more units in the Azure queue, a provisioned Cosmos DB and more workers on Google Cloud, to separate the setting from the service.
- The start of a run measured apart, to confirm or discard the reading of the middle size.
- What the bills say, when they arrive, against the list prices in the repository.

The code, the templates and the raw result of every run are in [the repository](https://github.com/narditech/million-requests-lab). If a number here does not match a file in `results/`, the file is right. And if you run it with other sizes, I would like to see your table.
