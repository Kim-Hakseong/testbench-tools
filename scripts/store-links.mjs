#!/usr/bin/env node
// store-links.mjs: puts the App Store links of content/store-links.json into the static app pages
// (public/apps/rowhatch, barhatch, hikaecho, dokhae). Runs after `next build`, on the export in out/, so the
// link of an app has one place in the whole site.
//
// In a page:  <!--STORE:rowhatch-->text before the launch<!--LIVE text with <a href="{url}"> --><!--/STORE-->
// Link empty: the first text stays. Link set: the LIVE text takes its place. The marks go in both cases.
//
//   node scripts/store-links.mjs [out directory]

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = process.argv[2] ?? join(ROOT, "apps/web/out");
const { $comment, ...links } = JSON.parse(readFileSync(join(ROOT, "apps/web/content/store-links.json"), "utf8"));

for (const [app, url] of Object.entries(links))
  if (url !== "" && !/^https:\/\/apps\.apple\.com\/([a-z]{2}\/)?app\/id\d{9,10}$/.test(url)) throw new Error(`store-links.json: ${app}: not an App Store link: ${url}`);

const MARK = /<!--STORE:([a-z]+)-->([\s\S]*?)<!--LIVE ([\s\S]*?)-->\s*<!--\/STORE-->/g;
let filled = 0;
for (const app of Object.keys(links)) {
  const dir = join(OUT, "apps", app);
  let marks = 0;
  for (const name of readdirSync(dir, { recursive: true })) {
    if (!name.endsWith(".html")) continue;
    const file = join(dir, name);
    const before = readFileSync(file, "utf8");
    const after = before.replace(MARK, (_, key, pending, live) => {
      if (!(key in links)) throw new Error(`${file}: unknown app "${key}"`);
      marks++;
      return links[key] ? live.trim().replaceAll("{url}", links[key]) : pending;
    });
    if (after.includes("STORE:") || after.includes("<!--LIVE")) throw new Error(`${file}: a store mark is not closed`);
    if (after !== before) writeFileSync(file, after);
  }
  // Marks are gone after a first run; a second run on the same export changes nothing.
  if (links[app]) filled++;
  console.log(`  ${app}: ${links[app] || "no link yet"}${marks ? `, ${marks} place(s)` : ""}`);
}
console.log(`✓ store links: ${filled} of ${Object.keys(links).length} apps on sale`);
