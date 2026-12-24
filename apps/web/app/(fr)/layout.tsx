import type { Metadata } from "next";
import { RootShell } from "@/components/RootShell";

// One page in French, the iPhone app's. The header and footer stay English.
export const metadata: Metadata = {
  metadataBase: new URL("https://testbench.tools"),
  twitter: { card: "summary_large_image" },
};

export default function FrLayout({ children }: { children: React.ReactNode }) {
  return (
    <RootShell lang="en" htmlLang="fr">
      {children}
    </RootShell>
  );
}
