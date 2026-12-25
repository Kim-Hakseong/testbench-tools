import Link from "next/link";
import { CARD_DESC, CATEGORY_NAMES, LOCALE_PREFIX } from "@/content/i18n";
import { NOTES } from "@/content/notes";
import { CATEGORIES, TOOLS, type ToolMeta } from "@/content/tools-meta";
import { CATEGORY_ACCENT, CATEGORY_GLOW } from "@/lib/category-style";
import { UsageBeacon } from "@/components/tool/UsageBeacon";
import { AppCard, CARD_IN_PAGE } from "./AppCard";
import { CustomBuildCta } from "./CustomBuildCta";
import { NextStep } from "./NextStep";

type ShellLocale = "en" | "ko" | "de" | "ja";

const WORDS: Record<ShellLocale, { tools: string; related: string; soon: string }> = {
  en: { tools: "Tools", related: "Related tools", soon: "Soon" },
  ko: { tools: "툴", related: "관련 툴", soon: "준비 중" },
  de: { tools: "Tools", related: "Weitere Tools", soon: "Soon" },
  ja: { tools: "ツール", related: "関連ツール", soon: "準備中" },
};
/** Name and description in the page's language, where the tool has a page in it. */
const ownWords = (tool: ToolMeta, locale: ShellLocale) =>
  locale === "ko" ? [tool.koName, tool.koDescription] : locale === "de" ? [tool.deName, tool.deDescription] : locale === "ja" ? [tool.jaName, tool.jaDescription] : [];

/**
 * Common tool-page frame (DESIGN §6 anatomy):
 * breadcrumb → serif H1 + one-line description → children
 * (tool panel, ad slots, AEO sections, FAQ, related tools).
 */
export function ToolShell({
  slug,
  locale = "en",
  children,
}: {
  slug: string;
  locale?: ShellLocale;
  children: React.ReactNode;
}) {
  const tool = TOOLS.find((t) => t.slug === slug);
  if (!tool) throw new Error(`Unknown tool slug: ${slug}`);
  const category = CATEGORIES.find((c) => c.id === tool.category)!;
  const [ownName, ownDescription] = ownWords(tool, locale);
  const name = ownName ?? tool.name;
  const description = ownDescription ?? tool.description;

  return (
    <article
      className="border-b border-line-soft"
      style={{ backgroundImage: CATEGORY_GLOW[tool.category] }}
    >
      <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="font-mono text-xs text-mute">
          <Link href={LOCALE_PREFIX[locale]} className="transition-colors hover:text-body">
            {WORDS[locale].tools}
          </Link>
          <span className="mx-1.5">/</span>
          <span style={{ color: CATEGORY_ACCENT[tool.category] }}>
            {locale === "ko" ? category.koName : locale === "en" ? category.name : CATEGORY_NAMES[locale][category.id]}
          </span>
        </nav>
        <h1 className="mt-4 text-4xl sm:text-5xl">{name}</h1>
        <p className="mt-3 max-w-2xl text-[15px] text-mute">{description}</p>
        <div className="mt-8">
          <UsageBeacon slug={slug}>{children}</UsageBeacon>
        </div>
        {(locale === "en" || locale === "ko") && (
          <>
            <NextStep slug={slug} locale={locale} />
            {locale === "en" && !CARD_IN_PAGE.has(slug) && <AppCard slug={slug} />}
            <CustomBuildCta slug={slug} locale={locale} />
          </>
        )}
        {locale === "en" && <FieldNotes slug={slug} />}
      </div>
    </article>
  );
}

/** Links to the field notes written about this tool's subject. */
function FieldNotes({ slug }: { slug: string }) {
  const notes = NOTES.filter((n) => n.tools.includes(slug));
  if (notes.length === 0) return null;
  return (
    <aside className="mt-8">
      <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">Field notes</h2>
      <ul className="mt-2 space-y-1 text-[14px]">
        {notes.map((n) => (
          <li key={n.slug}>
            <Link href={`/notes/${n.slug}/`} className="text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink">
              {n.title}
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** 3 related-tool cards; unbuilt tools render as non-link "Soon" cards. */
export function RelatedTools({ slugs, locale = "en" }: { slugs: string[]; locale?: ShellLocale }) {
  const tools = slugs
    .map((s) => TOOLS.find((t) => t.slug === s))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <section className="mt-12">
      <h2 className="tb-display text-2xl">{WORDS[locale].related}</h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tools.map((tool) => {
          // Link to the page in this page's language where there is one; else the EN page.
          const [ownName, ownDescription] = ownWords(tool, locale);
          const own = locale === "ko" ? tool.locale !== "en" && tool.status === "live" : ownName !== undefined;
          const href = own ? `${LOCALE_PREFIX[locale]}tools/${tool.slug}/` : tool.locale === "ko" ? `/ko/tools/${tool.slug}/` : `/tools/${tool.slug}/`;
          const name = ownName ?? tool.name;
          const description = ownDescription ?? CARD_DESC[locale]?.[tool.slug] ?? tool.description;
          const inner = (
            <>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-medium text-ink">{name}</h3>
                {tool.status === "soon" && (
                  <span className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-mute">
                    {WORDS[locale].soon}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[13px] leading-snug text-mute">{description}</p>
            </>
          );
          const cls = "block rounded-card border border-line-soft bg-surface p-4 transition-all duration-200";
          return tool.status === "live" ? (
            <Link key={tool.slug} href={href} className={`${cls} hover:-translate-y-0.5 hover:border-line-strong`}>
              {inner}
            </Link>
          ) : (
            <div key={tool.slug} className={cls}>
              {inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}
