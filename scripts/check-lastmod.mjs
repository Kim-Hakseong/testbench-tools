#!/usr/bin/env node
// check-lastmod.mjs — every live tool must have a date in lastmod.json.
//
// The sitemap takes <lastmod> from that file and IndexNow (indexnow.mjs --since)
// picks the changed pages by it. A tool missing there is deployed without a date
// and is never announced. make-lastmod.mjs reads git, so a new page gets its date
// only once it is committed: commit, run it, commit the JSON.

import { readFileSync } from "node:fs";

const meta = readFileSync(new URL("../apps/web/content/tools-meta.ts", import.meta.url), "utf8");
const dates = JSON.parse(readFileSync(new URL("../apps/web/content/lastmod.json", import.meta.url), "utf8"));
const live = [...meta.matchAll(/\{\s*slug:\s*"([a-z0-9-]+)"[^}]*?status:\s*"live"[^}]*?\}/g)].map((m) => m[1]);
const missing = live.filter((slug) => !dates[slug]);

if (live.length < 50 || missing.length) {
  console.log(`✗ lastmod: ${live.length} live tools read; no date for: ${missing.join(", ") || "-"}`);
  process.exit(1);
}
console.log(`✓ lastmod: all ${live.length} live tools have a date`);
