// Copy for the custom-build inquiry notice (tool pages), the Contact form and the Privacy item.
// Operator: TECHSENSE. No testimonials, no client names, no claims beyond what is written here.

export const CB = {
  en: {
    core: "We can build a tool like this for your own file format or protocol. Send us a sample file or the spec.",
    accepts:
      "We build software that can be made and verified from sample files or spec documents alone: file converters and viewers, protocol frame decoders and builders, data clean-up and analysis scripts, automatic test reports, and virtual devices (simulators). Small jobs welcome.",
    alsoReports:
      "We also prepare reliability prediction reports (MIL-HDBK-217F Notice 2, part stress) from your parts list and operating conditions.",
    report: {
      heading: "Prediction reports",
      core: "Need this as a written report? Send us your parts list and operating conditions, and we prepare a MIL-HDBK-217F Notice 2 part stress prediction with every factor and its handbook page listed.",
      note: "It is a calculation from the handbook, not a test result or a certification. If your list has parts we cannot model, we tell you before any work starts.",
      link: "Ask about a report →",
      sample: "See a sample report (PDF, 16 pages, fictional board)",
      sampleHref: "/samples/mtbf-prediction-report-sample.pdf",
    },
    notOffered:
      "Not offered: connecting to live equipment, on-site installation or commissioning, VeriStand or TestStand system integration, or anything that needs hardware to verify.",
    delivery: "Delivered as a single file that runs in your browser, or as a desktop tool. Your data never leaves your computer.",
    operator: "Operated by TECHSENSE. We reply within 3 business days.",
    consentBefore: "I agree that TECHSENSE stores this inquiry to reply to it. It is deleted after 90 days, and your IP address is not stored. (",
    consentLink: "Privacy policy",
    consentAfter: ")",
    privacyHref: "/privacy/",
    toolLink: "Tell us what you need →",
    heading: "Custom builds",
    sent: "Received. We reply within 3 business days.",
    labels: {
      name: "Name (optional)",
      email: "Email",
      company: "Company (optional)",
      need: "What do you need? (even one line about the file format or device name helps)",
      format: "File format or protocol (optional)",
      sample: "Can you send a sample file or the spec?",
      yes: "Yes",
      no: "No",
      unsure: "Not sure",
      timeline: "Timeline",
      submit: "Send inquiry",
    },
    privacy: {
      heading: "Custom build inquiries",
      body: "The custom build inquiry form on the Contact page is the one place on this site that stores anything you type. It collects the name, email address, company (optional), description of the need, file format or protocol, whether you can send a sample or spec, and timeline that you enter, plus the page you came from. We use it only to reply to you. It is stored in Cloudflare (D1) and passed on to the operator, TECHSENSE, and is deleted after 90 days. Your IP address is not stored, no cookies are used, and files cannot be uploaded through the form; the tools themselves still run entirely in your browser. Questions or deletion requests: contact@testbench.tools.",
    },
  },
  ko: {
    core: "이 도구 같은 것을 귀사 파일 형식·프로토콜에 맞춰 만들어 드립니다. 샘플 파일이나 규격 문서를 보내 주세요.",
    accepts:
      "샘플 파일이나 규격 문서만으로 만들고 검증할 수 있는 소프트웨어를 만듭니다: 전용 파일 변환기·뷰어, 프로토콜 프레임 디코더·빌더, 데이터 정리·분석 스크립트, 시험 성적서 자동 생성, 가상 장치(시뮬레이터). 작은 작업도 받습니다.",
    alsoReports: "부품 목록과 사용 조건을 받아 신뢰성 예측 보고서(MIL-HDBK-217F Notice 2, 부품 스트레스 분석)도 작성합니다.",
    notOffered: "받지 않는 일: 실장비 연동, 현장 설치·시운전, VeriStand·TestStand 시스템 통합, 하드웨어가 있어야 검증되는 작업.",
    delivery: "브라우저에서 바로 도는 단일 파일 또는 데스크톱 도구로 납품합니다. 데이터는 귀사 컴퓨터 밖으로 나가지 않습니다.",
    operator: "운영: TECHSENSE. 영업일 3일 이내에 회신합니다.",
    consentBefore: "문의에 답하기 위해 TECHSENSE가 이 내용을 저장하는 데 동의합니다. 90일 뒤 삭제하며 IP 주소는 저장하지 않습니다. (",
    consentLink: "개인정보처리방침",
    consentAfter: ")",
    privacyHref: "/ko/privacy/",
    toolLink: "의뢰 문의하기 →",
    heading: "맞춤 제작",
    sent: "받았습니다. 영업일 3일 이내에 회신합니다.",
    labels: {
      name: "이름 (선택)",
      email: "이메일",
      company: "회사 (선택)",
      need: "필요한 것 (파일 형식이나 장치 이름을 한 줄이라도 적어 주세요)",
      format: "파일 형식 또는 프로토콜 (선택)",
      sample: "샘플 파일이나 규격 문서를 보낼 수 있나요?",
      yes: "예",
      no: "아니오",
      unsure: "잘 모르겠음",
      timeline: "희망 일정",
      submit: "문의 보내기",
    },
    privacy: {
      heading: "맞춤 제작 문의",
      body: "문의 페이지의 맞춤 제작 문의 폼은 이 사이트에서 입력한 내용을 저장하는 유일한 곳입니다. 입력한 이름, 이메일 주소, 회사(선택), 필요한 내용, 파일 형식 또는 프로토콜, 샘플·규격 제공 여부, 희망 일정과 유입된 페이지를 수집합니다. 목적은 회신뿐입니다. 내용은 Cloudflare(D1)에 저장되어 운영자인 TECHSENSE에게 전달되며 90일 뒤 삭제합니다. IP 주소는 저장하지 않고 쿠키도 쓰지 않으며, 폼으로 파일을 올릴 수 없습니다. 도구 자체는 여전히 전적으로 브라우저 안에서 실행됩니다. 문의·삭제 요청: contact@testbench.tools.",
    },
  },
} as const;

export type CbLocale = keyof typeof CB;
