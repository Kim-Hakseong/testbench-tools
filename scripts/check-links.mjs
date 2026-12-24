#!/usr/bin/env node
// check-links.mjs — build-time guard for internal links and hreflang (zero-dep).
//
// Tool pages now exist in up to three languages. Search engines ignore a
// hreflang pair unless both pages name each other, and nothing on screen shows
// when one side is forgotten. This reads the static export in apps/web/out/ and
// fails on: a link to a page that does not exist, a hreflang that is not
// returned, a page whose hreflang set leaves out the page itself, a wrong
// <html lang>, and a sitemap entry without a page.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const OUT = new URL("../apps/web/out/", import.meta.url).pathname;
const SITE = "https://testbench.tools";
const pages = new Map();

(function walk(dir, url) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, `${url}${name}/`);
    else if (name === "index.html") pages.set(url, readFileSync(p, "utf8"));
    else if (name.endsWith(".html")) pages.set(url + name, readFileSync(p, "utf8"));
  }
})(OUT, "/");

const local = (href) => href.replace(/&amp;/g, "&").replace(SITE, "") || "/";
const exists = (path) => pages.has(path) || (existsSync(join(OUT, path)) && statSync(join(OUT, path)).isFile());
const problems = [];

const alternates = new Map([...pages].map(([url, html]) => [
  url,
  [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"/gi)].map((m) => ({ lang: m[1], url: local(m[2]) })),
]));

for (const [url, html] of pages) {
  for (const m of html.matchAll(/<a [^>]*?href="([^"#?]+)/g)) {
    const to = local(m[1]);
    // /go/ and /hire/ are answered by a Worker, not by a file.
    if (to.startsWith("/") && !to.startsWith("//") && !/^\/(go|hire)\//.test(to) && !exists(decodeURI(to))) problems.push(`${url} links to ${to}, which does not exist`);
  }
  const own = alternates.get(url);
  if (own.length && !own.some((a) => a.url === url)) problems.push(`${url} leaves itself out of its hreflang set`);
  for (const a of own) {
    if (!pages.has(a.url)) problems.push(`${url} has hreflang ${a.lang} to ${a.url}, which does not exist`);
    else if (!alternates.get(a.url).some((b) => b.url === url)) problems.push(`${url} names ${a.url} (${a.lang}), but not the other way round`);
  }
  const prefix = /^\/(ko|ja|de|zh)\//.exec(url)?.[1];
  const lang = /<html[^>]*\blang="([^"]*)"/.exec(html)?.[1] ?? "";
  if (prefix && !lang.startsWith(prefix)) problems.push(`${url} says lang="${lang}"`);
}
for (const m of readFileSync(join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]*)/g)) {
  if (!exists(local(m[1]))) problems.push(`sitemap.xml lists ${m[1]}, which does not exist`);
}

if (problems.length) {
  console.log(`✗ links: ${problems.length} problem(s)\n  ${problems.slice(0, 40).join("\n  ")}`);
  process.exit(1);
}
console.log(`✓ links: ${pages.size} pages, every internal link, hreflang pair and sitemap entry resolves`);
