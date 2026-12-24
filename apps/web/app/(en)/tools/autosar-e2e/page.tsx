import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { E2eTool } from "@/components/tool/E2eTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "AUTOSAR E2E CRC Calculator — Profile 1, 2, 5, 11 and others";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/autosar-e2e/" },
  title: TITLE,
  description:
    "Calculate and check AUTOSAR E2E protection online: CRC, counter, data ID and length for profiles 1, 2, 4, 5, 6, 7, 8, 11, 22 and 44, tested with the examples of the standard.",
  openGraph: { url: "/tools/autosar-e2e/",
    images: ["/og/autosar-e2e.png"], siteName: "TestBench.tools", title: TITLE, description: "Protect or check a message with an AUTOSAR E2E profile and see which bytes the CRC runs over.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "Why does my E2E CRC not match although the polynomial is right?",
    a: "Mostly because of the data ID. It is part of the CRC but is not sent in profiles 1, 2, 5, 6, 11 and 22, so nothing in the message shows that it is wrong or in the wrong byte order. Paste the message under “Check a message”: if swapped bytes or another data ID mode would make it right, the page says so.",
  },
  {
    q: "Is the CRC of profile 1 the same as CRC-8 SAE J1850?",
    a: "It has the same polynomial, 0x1D, but start and final XOR value are both 0x00 in effect, where SAE J1850 uses 0xFF for both. That is why a plain SAE J1850 calculator gives another result.",
  },
  {
    q: "In which order are the CRC bytes sent?",
    a: "Profile 5 sends the low byte first. Profiles 4, 6, 7, 8 and 44 send the high byte first. Profiles 1, 2, 11 and 22 have only one byte.",
  },
  {
    q: "What is the offset for?",
    a: "It says how many bytes stand in front of the E2E header, for instance 8 for a message with a SOME/IP header. These bytes are part of the CRC. The AUTOSAR configuration gives the offset in bits, so 64 there means 8 here.",
  },
  {
    q: "Which values can the counter have?",
    a: "0 to 14 in profiles 1 and 11, which never send 15; 0 to 15 in profiles 2 and 22; 0 to 255 in profiles 5 and 6; 16 bits in 4 and 44; 32 bits in 7 and 8.",
  },
  {
    q: "Is anything uploaded?",
    a: "No. The calculation runs in your browser.",
  },
];

const C_SNIPPET = `#include <stdint.h>
#include <stddef.h>

static uint16_t crc16_ccitt(uint16_t crc, uint8_t byte)
{
    crc ^= (uint16_t)(byte << 8);
    for (int i = 0; i < 8; i++)
        crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
    return crc;
}

/* E2E profile 5 with the header at the start of the message:
 * byte 0 and 1 = CRC, low byte first; byte 2 = counter.
 * Data ID 0x1234, 8 zero bytes, counter 0 -> 1C CA 00 00 00 00 00 00 */
void e2e_p05_protect(uint8_t *msg, size_t len, uint16_t data_id, uint8_t counter)
{
    uint16_t crc = 0xFFFF;
    msg[2] = counter;
    for (size_t i = 2; i < len; i++)
        crc = crc16_ccitt(crc, msg[i]);
    crc = crc16_ccitt(crc, (uint8_t)(data_id & 0xFF));
    crc = crc16_ccitt(crc, (uint8_t)(data_id >> 8));
    msg[0] = (uint8_t)(crc & 0xFF);
    msg[1] = (uint8_t)(crc >> 8);
}`;

const HEADERS: [string, string, string][] = [
  ["1, 11", "CRC-8 0x1D · counter 4 bits", "data ID 16 bits, in front of the data in the CRC"],
  ["2, 22", "CRC-8 0x2F · counter 4 bits", "one data ID byte for each counter value, behind the data in the CRC"],
  ["4, 44", "length 16 · counter 16 · data ID 32 · CRC-32 0xF4ACFB13", "data ID is sent"],
  ["5", "CRC-16 0x1021 · counter 8", "data ID 16 bits, low byte first, behind the data in the CRC"],
  ["6", "CRC-16 0x1021 · length 16 · counter 8", "data ID 16 bits, high byte first, behind the data in the CRC"],
  ["7", "CRC-64 · length 32 · counter 32 · data ID 32", "data ID is sent"],
  ["8", "CRC-32 0xF4ACFB13 · length 32 · counter 32 · data ID 32", "data ID is sent"],
];

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "AUTOSAR E2E CRC Calculator", description: metadata.description!, slug: "autosar-e2e", faqs: FAQS })} />
      <ToolShell slug="autosar-e2e">
        <E2eTool />
        <AdSlot id="autosar-e2e-results" />

        <AnswerBox>
          AUTOSAR end-to-end protection adds a small header to a message, so that
          the receiver notices corrupted, lost, repeated and misdirected data.
          This page fills in that header for ten profiles, checks a message you
          received, and shows exactly which bytes go into the CRC, in which
          order.
        </AnswerBox>

        <Section title="Protect and check">
          <p>
            To protect a message, enter it with room for the header; whatever
            stands in those places is replaced. The coloured bytes in the result
            are the header. Then switch to “Check a message” to see the same
            message from the side of the receiver, or paste one from a trace.
          </p>
          <DataWell>
            Profile 5 · data ID 0x1234 · 8 bytes, all zero · counter 0
            <br />
            CRC over 00 00 00 00 00 00 <span className="text-ok">34 12</span>
            <br />
            sent: <span className="text-ok">1C CA</span> 00 00 00 00 00 00
          </DataWell>
          <p>
            This is the example in table 6.53 of the AUTOSAR specification. A
            CRC-16 calculator gives the same number, 0xCA1C, if you append the
            data ID yourself: the profile only defines what goes into a CRC that
            is otherwise the ordinary CRC-16/CCITT-FALSE.
          </p>
        </Section>

        <Section title="When a message fails">
          <p>
            Below the calculated CRC, the page lists set-ups that would make the
            message right: a data ID with its bytes swapped, another data ID mode
            in profiles 1 and 11, a CRC in the wrong byte order, another profile.
            For profiles 5 and 6 it can also name the one data ID that fits, which
            tells you at once whether sender and receiver were configured from
            different versions of a file.
          </p>
          <p>
            Check a second message before you trust such a hint. With one CRC
            byte, one wrong guess in 256 fits by chance.
          </p>
        </Section>

        <AdSlot id="autosar-e2e-content" />

        <Section title="The headers">
          <div className="overflow-x-auto rounded-card border border-line-soft">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line-soft text-xs uppercase tracking-wide text-mute">
                  <th className="px-4 py-2.5 font-medium">Profile</th>
                  <th className="px-4 py-2.5 font-medium">In the message</th>
                  <th className="px-4 py-2.5 font-medium">Data ID</th>
                </tr>
              </thead>
              <tbody>
                {HEADERS.map(([p, header, id]) => (
                  <tr key={p} className="border-b border-line-soft last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] text-ink">{p}</td>
                    <td className="px-4 py-2.5 font-mono text-[13px] text-body">{header}</td>
                    <td className="px-4 py-2.5 text-mute">{id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Profiles 1 and 2 are kept for existing projects; the specification
            asks new ones to use 11 and 22, which are built the same way. The
            page puts the header where the standard variants have it, in one
            piece at the offset. Profiles 1 and 11 can also be configured with the
            CRC and the counter in separate places; that is not covered.
          </p>
          <p>
            Source: AUTOSAR E2E Protocol Specification, Foundation R22-11. Its
            printed protocol examples for these ten profiles are part of this
            site&apos;s automated tests, together with 168 random messages from
            the open-source library autosar-e2e. This page is an aid for
            development and debugging. It is not a safety element and does not
            replace the qualified library in your ECU.
          </p>
        </Section>

        <Section title="C implementation of profile 5">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["crc-8", "crc-16-ccitt", "crc-identifier"]} />
      </ToolShell>
    </>
  );
}
