import type { SiteLocale } from "@/content/i18n";
import store from "@/content/store-links.json";

// Our apps in Apple's App Store, for /apps/. An app of store-links.json is
// listed as soon as it has a link there.
//
// Countries: checked with Apple's lookup on 2026-12-24 in 59 countries, all 27
// of the EU among them. The German page says "not in Germany" where that holds.

type Terms = "freePro" | "freeUnlock" | "paid" | "freePacks";
type Limit = "notEu" | "mostlyNotEu" | "japanOnly";

export interface AppleApp {
  key: string;
  name: string;
  platforms: string;
  terms: Terms;
  /** Where the button goes; `src` is added to links that pass our click counter. */
  href: string;
  /** Page about the app, by language; other languages get the English one. */
  page?: Partial<Record<SiteLocale, string>> & { en: string };
  limit?: Limit;
  /** Not in the App Store of mainland China. */
  notChina?: boolean;
  text: Record<SiteLocale, string>;
}

const ALL: AppleApp[] = [
  {
    key: "msg-eml-viewer",
    name: "MSG/EML Viewer",
    platforms: "iPhone · iPad",
    terms: "freePro",
    href: "/go/msg-eml-viewer",
    page: { en: "/apps/msg-eml-viewer/", de: "/de/apps/msg-eml-viewer/", ja: "/ja/apps/msg-eml-viewer/" },
    notChina: true,
    text: {
      en: "Opens winmail.dat, Outlook messages (.msg) and .eml files, and takes the attachments out.",
      ko: "winmail.dat, Outlook 메일(.msg), .eml 파일을 열고 첨부 파일을 꺼냅니다.",
      ja: "winmail.dat、Outlookのメール（.msg）、.emlを開き、添付ファイルを取り出します。",
      de: "Öffnet winmail.dat, Outlook-Nachrichten (.msg) und .eml und holt die Anhänge heraus.",
      zh: "打开 winmail.dat、Outlook 邮件（.msg）和 .eml 文件，并取出附件。",
    },
  },
  {
    key: "wireside",
    name: "Wireside",
    platforms: "iPhone · iPad",
    terms: "freePro",
    href: "/go/wireside",
    text: {
      en: "Shows the flows of your own Node-RED server with their status and debug messages, and runs inject nodes.",
      ko: "내 Node-RED 서버의 플로우와 상태, 디버그 메시지를 보고 inject 노드를 실행합니다.",
      ja: "自分のNode-REDサーバのフローと状態、デバッグメッセージを表示し、injectノードを実行します。",
      de: "Zeigt die Flows Ihres Node-RED-Servers mit Status und Debug-Meldungen und löst Inject-Knoten aus.",
      zh: "查看自己的 Node-RED 服务器上的流程、状态和调试消息，并可触发 inject 节点。",
    },
  },
  {
    key: "register-pocket",
    name: "Register Pocket",
    platforms: "iPhone · iPad",
    terms: "freeUnlock",
    href: "/go/register-pocket",
    limit: "mostlyNotEu",
    text: {
      en: "Reads the registers of a Modbus TCP device and charts them. Writing and recording come with the one-time unlock.",
      ko: "Modbus TCP 장비의 레지스터를 읽고 차트로 보여 줍니다. 쓰기와 기록은 한 번 구매하면 열립니다.",
      ja: "Modbus TCP機器のレジスタを読み取り、グラフで表示します。書き込みと記録は買い切りで使えます。",
      de: "Liest die Register eines Modbus-TCP-Geräts und zeigt sie als Kurve. Schreiben und Aufzeichnen schaltet ein Einmalkauf frei.",
      zh: "读取 Modbus TCP 设备的寄存器并绘制曲线。写入和记录功能需一次性购买解锁。",
    },
  },
  {
    key: "testbench-viewer",
    name: "TestBench Viewer",
    platforms: "iPhone · iPad",
    terms: "paid",
    href: "/go/testbench-viewer",
    limit: "notEu",
    notChina: true,
    text: {
      en: "Opens NI TDMS measurement files: groups, channels, properties, a zoomable plot, export to CSV and Excel.",
      ko: "NI TDMS 측정 파일을 엽니다. 그룹, 채널, 속성, 확대되는 그래프, CSV·Excel 내보내기를 지원합니다.",
      ja: "NIのTDMS計測ファイルを開きます。グループ、チャンネル、プロパティ、拡大できるグラフ、CSVとExcelへの書き出し。",
      de: "Öffnet TDMS-Messdateien von NI: Gruppen, Kanäle, Eigenschaften, zoombare Kurve, Export als CSV und Excel.",
      zh: "打开 NI TDMS 测量文件：组、通道、属性、可缩放曲线，可导出 CSV 和 Excel。",
    },
  },
  {
    key: "janggi",
    name: "Cho-Han Janggi",
    platforms: "iPhone · iPad",
    terms: "freePacks",
    href: "https://apps.apple.com/app/id6820148991",
    limit: "notEu",
    notChina: true,
    text: {
      en: "Something for after work: janggi, the Korean chess, in 3D, with lessons and puzzles.",
      ko: "퇴근 후를 위한 3D 장기입니다. 강좌와 외통수 문제가 들어 있습니다. 한국 App Store에서는 ‘3D장기: 초한의 결전’입니다.",
      ja: "仕事のあとの一局に。韓国の将棋「チャンギ」を3Dで。レッスンと詰めの問題つき。日本のApp Storeでは「楚漢チャンギ」です。",
      de: "Für den Feierabend: Janggi, das koreanische Schach, in 3D, mit Lektionen und Aufgaben.",
      zh: "工作之余的消遣：3D 韩国将棋（Janggi），附教程和残局练习。",
    },
  },
  {
    key: "rowhatch",
    name: "Rowhatch",
    platforms: "Mac",
    terms: "freeUnlock",
    href: store.rowhatch,
    page: { en: "/apps/rowhatch/" },
    text: {
      en: "Opens Microsoft Access databases (.mdb, .accdb). Exporting every row comes with the one-time unlock.",
      ko: "Microsoft Access 데이터베이스(.mdb, .accdb)를 엽니다. 모든 행 내보내기는 한 번 구매하면 열립니다.",
      ja: "Microsoft Accessのデータベース（.mdb、.accdb）を開きます。全行の書き出しは買い切りで使えます。",
      de: "Öffnet Microsoft-Access-Datenbanken (.mdb, .accdb). Den Export aller Zeilen schaltet ein Einmalkauf frei.",
      zh: "打开 Microsoft Access 数据库（.mdb、.accdb）。导出全部行需一次性购买解锁。",
    },
  },
  {
    key: "barhatch",
    name: "Barhatch",
    platforms: "Mac",
    terms: "freeUnlock",
    href: store.barhatch,
    page: { en: "/apps/barhatch/" },
    text: {
      en: "Makes barcodes, QR codes and sheets of labels as print files. The first 3 codes are free.",
      ko: "바코드, QR 코드, 라벨 시트를 인쇄용 파일로 만듭니다. 처음 코드 3개는 무료입니다.",
      ja: "バーコード、QRコード、ラベルシートを印刷用ファイルで作成します。最初の3コードは無料です。",
      de: "Erstellt Barcodes, QR-Codes und Etikettenbögen als Druckdateien. Die ersten 3 Codes sind kostenlos.",
      zh: "生成条形码、二维码和标签页的印刷文件。前 3 个码免费。",
    },
  },
  {
    key: "hikaecho",
    name: "ひかえ帳",
    platforms: "iPhone · iPad",
    terms: "freeUnlock",
    href: store.hikaecho,
    page: { en: "/apps/hikaecho/" },
    limit: "japanOnly",
    text: {
      en: "Quotes, delivery notes, invoices and receipts for small businesses in Japan. In Japanese only.",
      ko: "일본의 소규모 사업자를 위한 견적서·납품서·청구서·영수증 앱입니다. 일본어만 지원합니다.",
      ja: "見積書・納品書・請求書・領収書を作成し、控えを保管します。消費税1%にも対応しています。",
      de: "Angebote, Lieferscheine, Rechnungen und Quittungen für kleine Betriebe in Japan. Nur auf Japanisch.",
      zh: "面向日本小型商户的报价单、送货单、请款单和收据应用。仅支持日语。",
    },
  },
];

export const APPLE_APPS = ALL.filter((app) => app.href !== "");

export interface AppleAppsText {
  /** Line at the top of the page that leads to this part of it. */
  jump: string;
  heading: string;
  intro: string;
  button: string;
  more: string;
  terms: Record<Terms, string>;
  limit: Record<Limit, string>;
  notChina: string;
}

export const APPLE_TEXT: Record<SiteLocale, AppleAppsText> = {
  en: {
    jump: "Our apps in the App Store",
    heading: "In the App Store",
    intro: "Apps from TECHSENSE, who runs this site. Unlike the Windows programs above, some cost money or offer a purchase. None has a subscription.",
    button: "View in the App Store",
    more: "Help and details",
    terms: { freePro: "free · one optional purchase", freeUnlock: "free to try · one purchase unlocks the rest", paid: "paid once", freePacks: "free · optional packs" },
    limit: { notEu: "Not sold in the EU.", mostlyNotEu: "Not sold in most EU countries or in Norway.", japanOnly: "For Japan." },
    notChina: "Not in the App Store of mainland China.",
  },
  ko: {
    jump: "App Store의 앱",
    heading: "App Store의 앱",
    intro: "이 사이트를 운영하는 TECHSENSE의 앱입니다. 위의 Windows 프로그램과 달리 유료이거나 앱 내 구입이 있는 것도 있습니다. 구독은 없습니다.",
    button: "App Store에서 보기",
    more: "도움말과 자세한 내용(영어)",
    terms: { freePro: "무료 · 선택 구매 1개", freeUnlock: "무료로 시작 · 한 번 구매로 전체 사용", paid: "유료(한 번 결제)", freePacks: "무료 · 선택 구매 팩" },
    limit: { notEu: "EU에서는 판매하지 않습니다.", mostlyNotEu: "대부분의 EU 국가와 노르웨이에서는 판매하지 않습니다.", japanOnly: "일본용 앱입니다." },
    notChina: "중국 본토 App Store에는 없습니다.",
  },
  ja: {
    jump: "App Storeのアプリ",
    heading: "App Storeのアプリ",
    intro: "本サイトを運営するTECHSENSEのアプリです。上のWindows用プログラムと違い、有料のものやアプリ内課金のあるものがあります。サブスクリプションはありません。",
    button: "App Storeで見る",
    more: "使い方と詳細",
    terms: { freePro: "無料・任意の買い切り1つ", freeUnlock: "無料で試せる・買い切りですべて使える", paid: "有料（買い切り）", freePacks: "無料・任意の追加パック" },
    limit: { notEu: "EUでは販売していません。", mostlyNotEu: "EUのほとんどの国とノルウェーでは販売していません。", japanOnly: "日本向けのアプリです。" },
    notChina: "中国本土のApp Storeにはありません。",
  },
  de: {
    jump: "Unsere Apps im App Store",
    heading: "Im App Store",
    intro: "Apps von TECHSENSE, dem Betreiber dieser Website. Anders als die Windows-Programme oben kosten einige Geld oder bieten einen Kauf an. Ein Abo gibt es bei keiner.",
    button: "Im App Store ansehen",
    more: "Hilfe und Einzelheiten",
    terms: { freePro: "kostenlos · ein freiwilliger Einmalkauf", freeUnlock: "kostenlos testen · ein Einmalkauf schaltet alles frei", paid: "einmalig bezahlt", freePacks: "kostenlos · freiwillige Zusatzpakete" },
    limit: { notEu: "Nicht in Deutschland und der übrigen EU erhältlich.", mostlyNotEu: "Nicht in Deutschland, den meisten EU-Ländern und Norwegen erhältlich.", japanOnly: "Für Japan." },
    notChina: "Nicht im App Store von Festlandchina.",
  },
  zh: {
    jump: "App Store 应用",
    heading: "App Store 应用",
    intro: "由本站运营者 TECHSENSE 开发。与上面的 Windows 程序不同，其中一些需要付费或提供应用内购买。均无订阅。",
    button: "在 App Store 查看",
    more: "帮助与详情（英文）",
    terms: { freePro: "免费 · 一项可选购买", freeUnlock: "免费试用 · 一次购买解锁全部", paid: "一次性付费", freePacks: "免费 · 可选扩展包" },
    limit: { notEu: "欧盟地区未上架。", mostlyNotEu: "大多数欧盟国家和挪威未上架。", japanOnly: "面向日本。" },
    notChina: "中国大陆 App Store 未上架。",
  },
};
