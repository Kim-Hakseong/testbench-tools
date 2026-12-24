import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { CanBitTimingTool } from "@/components/tool/CanBitTimingTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "CAN Bit Timing Calculator — CAN FD, STM32, MCP2515 registers";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/can-bit-timing/" },
  title: TITLE,
  description:
    "Free CAN and CAN FD bit timing calculator: prescaler, segments and sample point for STM32 (bxCAN, FDCAN), MCP2515, MCP2518FD, FlexCAN and SJA1000, with register values and HAL code.",
  openGraph: { url: "/tools/can-bit-timing/",
    images: ["/og/can-bit-timing.png"], siteName: "TestBench.tools", title: TITLE, description: "Prescaler, segments, sample point, register values and HAL code for CAN and CAN FD controllers.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "What is a time quantum (tq)?",
    a: "The basic unit the CAN controller divides a bit into: tq = prescaler / f_clk. A bit is built from 1 sync quantum plus SEG1 and SEG2. More quanta per bit give finer sample-point placement and better resynchronization.",
  },
  {
    q: "Where do I find the CAN clock of my STM32?",
    a: "In STM32CubeMX on the clock tree. bxCAN runs from the APB1 clock, which is 42 MHz on an STM32F407 at full speed and 36 MHz on an STM32F103. FDCAN has a clock of its own, selected in the RCC (HSE, a PLL output or PCLK1), and an optional divider in front of the peripheral. Enter the clock that reaches the peripheral, not the core clock.",
  },
  {
    q: "Why must the bit rate error be zero for CAN?",
    a: "Unlike with a UART, all CAN nodes listen to every bit and must agree on its timing within a small budget, which the tolerance of the oscillators already uses. That is why CAN clocks are 8, 16, 40 or 80 MHz rather than arbitrary values. If no row shows 0 % error, change the clock.",
  },
  {
    q: "Which sample point should I choose?",
    a: "The one the other nodes on the bus use; it matters more that all nodes agree than what the value is. 87.5 % is common for classic CAN and recommended by CANopen. For CAN FD, many networks use 80 % in both phases, others 70 to 75 % in a fast data phase. Your network specification has the last word.",
  },
  {
    q: "Why does the page prefer the same prescaler for both phases of CAN FD?",
    a: "At the switch from the nominal to the data bit rate, the receiver goes on counting in quanta. If a quantum has the same length in both phases, the switch adds no extra phase error.",
  },
  {
    q: "What is the transceiver delay compensation?",
    a: "A sender reads back its own bits. In a fast data phase the delay through the transceiver is longer than a bit, so the controller has to compare later. The offset is usually the sample point of the data phase, counted in clock periods, and that is what the page writes. M_CAN and FDCAN can only do this with a data prescaler of 1 or 2.",
  },
  {
    q: "Is my data uploaded?",
    a: "No. The search runs locally in your browser.",
  },
];

const C_SNIPPET = `/* Without a HAL: STM32F407, CAN1, APB1 = 42 MHz, 500 kbit/s, 87.5 % wanted
 * prescaler 6, SEG1 = 11, SEG2 = 2, SJW = 2 -> 14 tq, sample point 85.7 %  */
CAN1->MCR |= CAN_MCR_INRQ;                 /* BTR is writable in this mode only */
while (!(CAN1->MSR & CAN_MSR_INAK)) { }
CAN1->BTR = ((2U  - 1U) << CAN_BTR_SJW_Pos)
          | ((2U  - 1U) << CAN_BTR_TS2_Pos)
          | ((11U - 1U) << CAN_BTR_TS1_Pos)
          | ((6U  - 1U) << CAN_BTR_BRP_Pos);   /* = 0x011A0005 */
CAN1->MCR &= ~CAN_MCR_INRQ;`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "CAN Bit Timing Calculator", description: metadata.description!, slug: "can-bit-timing", faqs: FAQS })} />
      <ToolShell slug="can-bit-timing">
        <CanBitTimingTool />
        <AdSlot id="can-bit-timing-results" />

        <AnswerBox>
          Choose your CAN controller, enter its clock and the bit rate, and this
          page lists the settings that fit into its registers: prescaler,
          segments, jump width and the sample point they give. For CAN FD it
          solves both phases together. The row you pick is shown as register
          values and, for STM32, as code for the HAL.
        </AnswerBox>

        <Section title="How a CAN bit is built">
          <p>
            The controller divides its clock by the prescaler; one period of the
            result is a time quantum. A bit is one sync quantum, then SEG1
            (propagation and phase 1), then SEG2 (phase 2). The bus is read
            between SEG1 and SEG2, so the sample point is{" "}
            <code>(1 + SEG1) / total</code> and the bit rate is{" "}
            <code>f_clk / (prescaler × total)</code>.
          </p>
          <p>
            The page tries every prescaler the controller has and keeps what
            its registers can hold. Exact bit rates come first, then the sample
            point nearest to yours, then more quanta per bit. SJW, the most a
            receiver may move its sample point to follow the sender, is set as
            large as SEG2 and the register allow.
          </p>
        </Section>

        <Section title="Worked example: CAN FD on an STM32G4">
          <DataWell>
            FDCAN clock 80 MHz · 500 kbit/s and 2 Mbit/s · sample points 80 %
            <br />
            nominal: 80 MHz / (1 × 160 tq) = <span className="text-ok">500 kbit/s</span>, SEG1 127, SEG2 32, (1 + 127) / 160 = <span className="text-ok">80 %</span>
            <br />
            data:{"    "}80 MHz / (1 × 40 tq) = <span className="text-ok">2 Mbit/s</span>, SEG1 31, SEG2 8, (1 + 31) / 40 = <span className="text-ok">80 %</span>
            <br />
            NBTP 0x3E007E1F · DBTP 0x00801E77 · delay offset 32
          </DataWell>
          <p>
            Registers store each value minus one; the HAL takes the plain
            numbers and subtracts itself. Mixing up the two gives a bus that
            almost works, with a bit rate a few percent off.
          </p>
        </Section>

        <AdSlot id="can-bit-timing-content" />

        <Section title="What each controller can hold">
          <ParamsTable
            rows={[
              { name: "STM32 bxCAN", value: "prescaler 1–1024 · SEG1 1–16 · SEG2 1–8", note: "SJW up to 4" },
              { name: "STM32 FDCAN, M_CAN", value: "1–512 · 2–256 · 2–128", note: "data phase 1–32 · 1–32 · 1–16" },
              { name: "MCP2515", value: "1–64 · 2–16 · 2–8", note: "a quantum is at least two crystal periods" },
              { name: "MCP2517FD, MCP2518FD", value: "1–256 · 2–256 · 1–128", note: "data phase 1–256 · 1–32 · 1–16" },
              { name: "NXP FlexCAN", value: "1–256 · 4–16 · 2–8", note: "register CTRL1, without the extended timing of CBT" },
              { name: "SJA1000", value: "1–64 · 1–16 · 1–8", note: "a quantum is at least two crystal periods; BTR0 and BTR1 are the same in many USB adapters" },
            ]}
          />
          <p>
            The limits and bit positions were taken from ST&apos;s CMSIS headers
            and the Linux CAN drivers, and the automated tests compare the
            register values with them. The search is compared with python-can.
            The settings were not tried on hardware for this page.
          </p>
        </Section>

        <Section title="In C, without a HAL">
          <CodeSnippet language="C" code={C_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["can-frame-decoder", "dbc-viewer", "stm32-timer"]} />
      </ToolShell>
    </>
  );
}
