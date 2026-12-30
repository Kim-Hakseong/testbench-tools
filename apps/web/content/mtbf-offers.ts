// The two paid jobs offered under the MTBF calculator. The only way to order is the
// inquiry form (/hire/go counts the click per src, then redirects to it); no payment here.
// The report method named here is the one packages/engine implements, and no other.

export const MTBF_OFFERS = {
  en: {
    heading: "Paid work",
    free: "This calculator and every other tool here stay free. These two jobs are for when you want us to do the work.",
    labels: { get: "You get", need: "We need", days: "Delivery", scope: "Scope" },
    order: "No payment is taken on this page. Send an inquiry; we reply within 3 business days with the price and delivery date, and you decide then. Files are exchanged by email after our reply. Operated by TECHSENSE.",
    offers: [
      {
        src: "mtbf-calculator",
        name: "MTBF prediction report",
        price: "from US$149",
        get: "A written MIL-HDBK-217F Notice 2 prediction as PDF: assumptions, every line with its factors and handbook page, the ten largest contributors and what was left out. Also the project file, which reopens in this calculator.",
        need: "Your parts list (CSV or XLSX with reference, quantity, description, value, package, part number), the operating environment, temperatures and quality level. Stress ratios or manufacturer failure rates if you have them.",
        days: "2 business days after we have the complete list and conditions; the date is confirmed before work starts.",
        scope: "An engineering estimate calculated by the handbook method. Not a test result, not a certification and not a statement of compliance. Telcordia and other methods are not offered. Values we have to assume are listed, and parts the handbook cannot model are named before work starts.",
        link: "Ask about a report →",
        sample: "See a sample report (fictional board)",
        sampleHref: "/samples/mtbf-report-sample.html",
      },
      {
        src: "mtbf-decoder",
        name: "Custom file or frame decoder",
        price: "from US$99",
        get: "A decoder for your file layout or protocol frame, as a single file with readable source that runs offline in your browser, checked against the samples you send.",
        need: "The format or protocol description, and a few sample files or captured frames with the values you expect from them. Send only data you are allowed to share, without personal data.",
        days: "5 business days after we have the description and samples; the date is confirmed before work starts.",
        scope: "Built and checked from your description and samples only. No connection to live equipment; cases your samples do not cover are not verified.",
        link: "Ask about a decoder →",
      },
    ],
  },
  ko: {
    heading: "유료 작업",
    free: "이 계산기를 포함한 모든 도구는 계속 무료입니다. 아래 두 가지는 작업을 맡기고 싶을 때를 위한 것입니다.",
    labels: { get: "받는 것", need: "보내실 것", days: "납기", scope: "범위" },
    order: "이 페이지에서는 결제를 받지 않습니다. 문의를 보내시면 영업일 3일 이내에 금액과 납기를 회신하며, 그때 결정하시면 됩니다. 파일은 회신 후 이메일로 주고받습니다. 운영: TECHSENSE.",
    offers: [
      {
        src: "mtbf-calculator",
        name: "MTBF 예측 보고서",
        price: "US$149부터",
        get: "MIL-HDBK-217F Notice 2 예측 보고서(PDF): 가정, 줄별 계수와 핸드북 쪽, 기여 상위 10개, 빠진 항목. 이 계산기에서 다시 열 수 있는 프로젝트 파일도 함께 드립니다. 보고서 언어는 한국어나 영어 중에서 고르며, 부품 종류 이름은 핸드북 영어 표기 그대로입니다.",
        need: "부품 목록(CSV·XLSX: 참조번호, 수량, 설명, 값, 패키지, 품번), 사용 환경, 온도, 품질 등급. 응력비나 제조사 고장률 자료가 있으면 함께 보내 주세요.",
        days: "목록과 조건을 모두 받은 뒤 영업일 2일. 착수 전에 날짜를 확정합니다.",
        scope: "핸드북 방식으로 계산한 공학적 추정치입니다. 시험 결과나 인증이 아니며, 규격 적합성을 보증하지 않습니다. Telcordia 등 다른 방식은 하지 않습니다. 가정해야 했던 값은 따로 적어 드리고, 핸드북으로 모델링할 수 없는 부품은 착수 전에 알려 드립니다.",
        link: "보고서 문의하기 →",
        sample: "견본 보고서 보기 (가상의 보드)",
        sampleHref: "/samples/mtbf-report-sample-ko.html",
      },
      {
        src: "mtbf-decoder",
        name: "전용 파일·프레임 디코더",
        price: "US$99부터",
        get: "귀사 파일 구조나 프로토콜 프레임을 해석하는 디코더. 소스를 읽을 수 있는 단일 파일로, 인터넷 없이 브라우저에서 돕니다. 보내신 샘플로 확인해 드립니다.",
        need: "형식·프로토콜 설명과 샘플 파일 또는 캡처한 프레임 몇 개, 거기서 나와야 하는 값. 공유해도 되는 데이터만, 개인정보를 빼고 보내 주세요.",
        days: "설명과 샘플을 받은 뒤 영업일 5일. 착수 전에 날짜를 확정합니다.",
        scope: "보내신 설명과 샘플만으로 만들고 검증합니다. 실장비에 연결하지 않으며, 샘플에 없는 경우는 검증되지 않습니다.",
        link: "디코더 문의하기 →",
      },
    ],
  },
} as const;
