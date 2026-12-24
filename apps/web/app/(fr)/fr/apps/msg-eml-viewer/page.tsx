import { MsgEmlBody, msgEmlMetadata } from "@/components/pages/MsgEmlBody";

export const metadata = msgEmlMetadata("fr");

export default function Page() {
  return <MsgEmlBody lang="fr" />;
}
