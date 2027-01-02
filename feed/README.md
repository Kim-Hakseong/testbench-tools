# feed.testbench.tools — passage feed

A separate Worker from the site, so that nothing here can affect testbench.tools.
It serves the reading passages of the iOS app **구조화 독해**
(`com.techsense.dokhae`) as public static JSON, which lets new passages reach
readers without another App Store review.

```
feed/
  wrangler.jsonc        name: dokhae-feed, custom domain feed.testbench.tools
  worker/index.js       a 404 — static assets answer everything that exists
  public/
    _headers            cache lifetimes and CORS
    index.html          a plain page describing the feed
    dokhae/v1/index.json
    dokhae/v1/passages/<id>-<first 12 of hash>.json
```

## The contract

`index.json` is the only document that changes:

```json
{
  "format": 1,
  "app": "com.techsense.dokhae",
  "generated": "2027-01-02T07:16:26Z",
  "count": 24,
  "passages": [
    {
      "id": "p001-map-scale",
      "title": "축척이 다르면 지도가 달라진다",
      "hash": "1cd4b67d…",          // SHA-256 of the passage file's bytes
      "bytes": 26455,
      "file": "passages/p001-map-scale-1cd4b67d29e9.json"
    }
  ]
}
```

A passage file is named after its own hash, so its URL never changes meaning and
is cached for a year; `index.json` lives for five minutes. The app compares each
hash against the passages in its own bundle and the ones it has already
downloaded, fetches only what differs, and verifies every file against its hash
and against the app's passage schema before anything is rendered. A file that
fails either check is discarded and the app keeps the passages it already had.

## Publishing

The files under `public/dokhae/v1/` are generated, not hand-written. They are
produced and deployed from the app repository, which holds the passage sources:

```sh
pnpm passage:add ~/new-passage.json     # validate, regenerate, deploy
```

That command runs the app's passage gate, rewrites `index.json` and the passage
files here, and runs `wrangler deploy --config feed/wrangler.jsonc`. Commit the
changed files here afterwards so this repository records what is being served.

## What it costs

The account is on the $5/month Workers paid plan, which includes 10M Worker
requests and 30M CPU-ms a month. This feed spends almost none of that, because
**requests answered by static assets are free and unmetered on every plan** —
they are not billed as Worker requests at all. The script here runs only for a
path that has no file.

| Daily app launches | Feed requests | Bytes out | Marginal cost |
|---|---|---|---|
| 1,000 | ~30k/month (one 6.4 KB index per device per day) | ~0.2 GB/month | $0.00 |
| 10,000 | ~300k/month | ~1.9 GB/month | $0.00 |

A new passage adds one download of ~15–26 KB per device, once: 10,000 devices
is ~0.2 GB in total, also $0.00. Cloudflare does not bill egress here.

The only metered path is the 404 above, and it has no bindings and makes no
subrequests, so even a million stray probes in a month cost about $0.30. That
is the cheap guard: a stranger hammering the feed hits the free asset layer,
and the one path that is billed does no work. If that ever changes, rate
limiting in the dashboard is the next step — nothing in this design needs to be
rewritten for it.

A paid plan does not make a Worker in front of this content a good idea. The
files never vary per request, so serving them from the edge is both the
cheapest and the most reliable shape, and a Worker on the hot path would only
add a failure mode. Cron, D1, Durable Objects and Queues are available on this
plan and none of them would make the feed simpler: the source of truth for a
passage is the app repository, and `index.json` is rebuilt there by the same
command that validates and deploys it.

Workers Logs (`observability`) is left off on purpose. It is affordable, but it
would record requests for a feed whose whole promise is that it cannot tell who
read what.

## Privacy

No bindings, no analytics, no logging, no cookies, no query parameters. The
Worker cannot attribute a request to anyone, and neither can we. Nothing a
learner writes in the app is ever sent anywhere.
