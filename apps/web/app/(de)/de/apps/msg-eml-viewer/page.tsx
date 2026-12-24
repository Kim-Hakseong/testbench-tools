import { MsgEmlBody, msgEmlMetadata } from "@/components/pages/MsgEmlBody";

export const metadata = msgEmlMetadata("de");

export default function Page() {
  return <MsgEmlBody lang="de" />;
}
