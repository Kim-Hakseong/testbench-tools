import { MsgEmlBody, msgEmlMetadata } from "@/components/pages/MsgEmlBody";

export const metadata = msgEmlMetadata("en");

export default function Page() {
  return <MsgEmlBody lang="en" />;
}
