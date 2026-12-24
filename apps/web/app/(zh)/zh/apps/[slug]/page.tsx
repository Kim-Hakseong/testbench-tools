import type { Metadata } from "next";
import { AppDetailBody } from "@/components/pages/AppDetailBody";
import links from "@/content/links.json";
import { APP_DETAIL } from "@/content/i18n";
import { sharedAlternates } from "@/lib/i18n";

interface Props { params: { slug: string } }

export function generateStaticParams() {
  return links.apps.map((app) => ({ slug: app.slug }));
}

export function generateMetadata({ params }: Props): Metadata {
  const app = links.apps.find((a) => a.slug === params.slug);
  if (!app) return {};
  const d = APP_DETAIL.zh.apps[app.slug];
  return {
    title: d ? `${app.name}: ${d.tagline.replace(/[.。]$/, "")}` : app.name,
    description: `${d?.tagline ?? app.description} ${APP_DETAIL.zh.metaSuffix}`,
    alternates: sharedAlternates(`apps/${params.slug}`, "zh"),
    openGraph: { images: ["/og/default.png"], url: `/zh/apps/${params.slug}/` },
  };
}

export default function Page({ params }: Props) {
  return <AppDetailBody locale="zh" slug={params.slug} />;
}
