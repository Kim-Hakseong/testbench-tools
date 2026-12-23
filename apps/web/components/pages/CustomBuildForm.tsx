// Contact page section #custom: custom-build inquiry form. Posts to /hire/inquiry (Worker tbt-inquiry).
// Works without JS; a small script fills in src, the display time and the "received" notice.
import { CB } from "@/content/custom-build";

const SCRIPT = `(function(){var f=document.getElementById("cb-form");if(!f)return;
var q=new URLSearchParams(location.search);var s=q.get("src");
if(s&&/^[a-z0-9-]{1,64}$/.test(s))f.elements.src.value=s;
f.elements.t.value=String(Date.now());
if(q.get("sent")==="1"){var n=document.getElementById("cb-sent");if(n)n.hidden=false;}})();`;

const input = "mt-1 w-full rounded-card border border-line-strong bg-surface px-3 py-2 text-[14px] text-ink";

export function CustomBuildForm({ locale }: { locale: "en" | "ko" }) {
  const t = CB[locale];
  const l = t.labels;
  return (
    <section id="custom" className="mt-12 border-t border-line-soft pt-8">
      <h2 className="tb-display text-2xl">{t.heading}</h2>
      <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-body">
        <p className="text-ink">{t.core}</p>
        <p>{t.accepts}</p>
        <p>{t.alsoReports}</p>
        <p>{t.notOffered}</p>
        <p>{t.delivery}</p>
        <p>{t.operator}</p>
      </div>
      <p id="cb-sent" hidden role="status" className="mt-4 rounded-card border border-line-strong p-3 text-[14px] text-ink">
        {t.sent}
      </p>
      <form id="cb-form" method="post" action="/hire/inquiry" className="mt-6 space-y-4 text-[14px]">
        <input type="hidden" name="lang" value={locale} />
        <input type="hidden" name="src" defaultValue="contact" />
        <input type="hidden" name="t" defaultValue="" />
        <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
          <label>
            website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        <label className="block">
          {l.name}
          <input type="text" name="name" maxLength={100} className={input} />
        </label>
        <label className="block">
          {l.email}
          <input type="email" name="email" required maxLength={200} className={input} />
        </label>
        <label className="block">
          {l.company}
          <input type="text" name="company" maxLength={500} className={input} />
        </label>
        <label className="block">
          {l.need}
          <textarea name="need" required maxLength={4000} rows={5} className={input} />
        </label>
        <label className="block">
          {l.format}
          <input type="text" name="format" maxLength={500} className={input} />
        </label>
        <label className="block">
          {l.sample}
          <select name="sample" defaultValue="unsure" className={input}>
            <option value="yes">{l.yes}</option>
            <option value="no">{l.no}</option>
            <option value="unsure">{l.unsure}</option>
          </select>
        </label>
        <label className="block">
          {l.timeline}
          <input type="text" name="timeline" maxLength={500} className={input} />
        </label>
        <label className="flex items-start gap-2 text-[13px] text-body">
          <input type="checkbox" name="consent" value="yes" required className="mt-1" />
          <span>
            {t.consentBefore}
            <a href={t.privacyHref} className="underline decoration-line-strong underline-offset-4">
              {t.consentLink}
            </a>
            {t.consentAfter}
          </span>
        </label>
        <button type="submit" className="rounded-card border border-line-strong px-4 py-2 font-medium text-ink hover:border-ink">
          {l.submit}
        </button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </section>
  );
}
