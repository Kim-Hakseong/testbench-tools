import Link from "next/link";
import { TOOLS } from "@/content/tools-meta";
import { noteBySlug } from "@/content/notes";

/**
 * Frame for a field note: breadcrumb → serif H1 → standfirst → source line →
 * body. Deliberately the same silhouette as ToolShell so a note reads as part
 * of the site rather than a bolted-on blog.
 */
export function NoteShell({
  slug,
  locale = "en",
  children,
}: {
  slug: string;
  locale?: "en" | "de";
  children: React.ReactNode;
}) {
  const note = noteBySlug(slug);
  if (!note) throw new Error(`Unknown note slug: ${slug}`);
  const de = locale === "de";
  const text = de ? note.de : note;
  if (!text) throw new Error(`Note has no German text: ${slug}`);

  return (
    <article className="border-b border-line-soft">
      <div className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="font-mono text-xs text-mute">
          <Link href={de ? "/de/" : "/"} className="transition-colors hover:text-body">
            Tools
          </Link>
          <span className="mx-1.5">/</span>
          {de ? (
            <span className="text-ok">Hinweis</span>
          ) : (
            <Link href="/notes/" className="text-ok transition-colors hover:text-body">
              Notes
            </Link>
          )}
        </nav>

        <h1 className="mt-4 text-4xl sm:text-5xl">{text.title}</h1>
        <p className="mt-3 text-[15px] text-mute">{text.description}</p>

        <p className="mt-5 border-t border-line-soft pt-4 font-mono text-xs text-mute">
          <time dateTime={note.published}>{note.published}</time>
          <span className="mx-2">·</span>
          {de ? "Quelle" : "Source"}: {text.source}
        </p>

        <div className="mt-8">{children}</div>

        {!note.general && <VerifyRequest title={note.title} />}

        <NoteTools slugs={note.tools} />
      </div>
    </article>
  );
}

/** Paragraph — one place to keep measure and rhythm consistent. */
export function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 text-[15px] leading-7 text-body">{children}</p>;
}

export function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-10 text-2xl text-ink sm:text-3xl">{children}</h2>;
}

/**
 * A quoted figure straight out of the source document. Monospaced and boxed so
 * a reader can tell at a glance which numbers are the manual's and which are
 * the argument being made about them.
 */
export function Quoted({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-btn border border-line-soft bg-elevated p-4">
      <div className="font-mono text-[13px] leading-6 text-body">{children}</div>
    </div>
  );
}

export function Callout({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-5 rounded-btn border border-line-strong bg-surface px-4 py-3 text-[15px] leading-7 text-ink">
      {children}
    </p>
  );
}

function NoteTools({ slugs }: { slugs: string[] }) {
  const tools = slugs
    .map((s) => TOOLS.find((t) => t.slug === s))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  if (tools.length === 0) return null;

  return (
    <aside className="mt-12 border-t border-line-soft pt-6">
      <h2 className="font-mono text-xs uppercase tracking-wide text-mute">
        Tools for this
      </h2>
      <ul className="mt-3 space-y-2">
        {tools.map((t) => (
          <li key={t.slug}>
            <Link
              href={`/tools/${t.slug}/`}
              className="text-[15px] text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-mute"
            >
              {t.name}
            </Link>
            <span className="ml-2 text-sm text-mute">{t.description}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/**
 * One line at the end of every note: the same kind of check, done for the
 * reader's own manual or instrument. Goes to the existing contact address with
 * the note named in the subject — no form, no new service.
 */
export function VerifyRequest({ title }: { title: string }) {
  const subject = encodeURIComponent(`Verification request — ${title}`);
  return (
    <p className="mt-10 border-t border-line-soft pt-5 text-[14px] leading-relaxed text-body" data-verify-request>
      Have a manual, datasheet or instrument reading that disagrees with itself like this one?{" "}
      <a href={`mailto:contact@testbench.tools?subject=${subject}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
        Send it for verification
      </a>{" "}
      or see <Link href="/contact/" className="underline decoration-line-strong underline-offset-4 hover:text-ink">contact</Link>.
    </p>
  );
}
