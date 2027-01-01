"use client";

import { useRef } from "react";

/**
 * A question to visitors, not a shop: would a paid offline batch converter be
 * worth building? It is not built and cannot be bought, and the box says so
 * before anyone opens it. Opening it sends one name to /hit, once per page
 * load, and nothing else; the box and the privacy page say that too.
 *
 * <details> on purpose: UsageBeacon counts inputs and buttons as use of the
 * tool, and opening this box is not use of the tool.
 *
 * Ends 2027-02-01. Fewer than 5 openings in total: remove it.
 */
const OFFER = {
  "tdms-to-csv": {
    format: "TDMS",
    free: (
      <>
        For one file at a time, this page and our{" "}
        <a href="/apps/tdms-converter/" className="underline decoration-line-strong underline-offset-4">free Windows app</a>{" "}
        stay free.
      </>
    ),
  },
  "stdf-viewer": { format: "STDF", free: <>For one file at a time, this page stays free.</> },
} as const;

export function BatchInterest({ slug }: { slug: keyof typeof OFFER }) {
  const sent = useRef(false);
  const { format, free } = OFFER[slug];

  const count = (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (!e.currentTarget.open || sent.current) return;
    sent.current = true;
    try {
      navigator.sendBeacon?.("/hit", `offer-batch-${slug}`);
    } catch {
      // Counting never gets in the way of the page.
    }
  };

  const subject = encodeURIComponent(`${format} batch converter`);
  return (
    <details onToggle={count} className="mt-6 rounded-card border border-line-soft bg-surface p-4" data-batch-interest={slug}>
      <summary className="cursor-pointer text-[14px] leading-relaxed text-body">
        <span className="font-medium text-ink">Whole folders of {format} files?</span>{" "}
        Offline batch converter for Windows, $49 once. Planned, not on sale yet.
      </summary>
      <div className="mt-3 max-w-2xl space-y-2 text-[14px] leading-relaxed text-body">
        <p>
          It does not exist yet. We are finding out whether enough people need it. It would convert a
          folder of {format} files to CSV or Excel on your own PC, from a window or from the command line,
          without a network connection.
        </p>
        <p>{free}</p>
        <p>
          If you would use it, tell us what your files are like:{" "}
          <a
            href={`mailto:contact@testbench.tools?subject=${subject}`}
            className="font-medium text-ink underline decoration-line-strong underline-offset-4"
          >
            contact@testbench.tools
          </a>
        </p>
        <p className="text-[13px] text-mute">Opening this box added one to a counter. Nothing about you or your file was sent.</p>
      </div>
    </details>
  );
}
