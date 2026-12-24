import type { FaqItem } from "@/components/tool/AeoBlocks";

// The page of our iPhone and iPad app MSG/EML Viewer, in six languages. What it
// says was checked against the app's code, version 1.1.1 (build 9). Button names
// are the app's own: it speaks English, German, Japanese, Korean and Chinese, so
// the French, Italian and Spanish texts give them in English.

export const MSG_EML_LANGS = ["en", "de", "ja", "fr", "it", "es"] as const;
export type MsgEmlLang = (typeof MSG_EML_LANGS)[number];

export const MSG_EML_STORE = "https://apps.apple.com/app/id6841425428";
/** US price of the one purchase, in USD. */
export const MSG_EML_PRO_USD = "4.99";

export const msgEmlPath = (lang: MsgEmlLang) => `${lang === "en" ? "" : `/${lang}`}/apps/msg-eml-viewer/`;

export interface MsgEmlText {
  label: string;
  ogLocale: string;
  title: string;
  description: string;
  cardDescription: string;
  lead: string;
  store: string;
  terms: string;
  /** What each picture shows: winmail.dat, an Outlook message, the headers. */
  shots: [string, string, string];
  shotsLabel: string;
  opens: { title: string; items: { name: string; text: string }[]; not: string };
  plans: { title: string; free: string; freeItems: string[]; pro: string; proItems: string[]; price: string };
  help: { title: string; cases: { title: string; steps: string[]; after: string }[] };
  /** Link to the part of the web tool that tells the sender what to change. */
  sender: { before: string; link: string; href: string };
  faqTitle: string;
  faqs: FaqItem[];
  privacy: { title: string; text: string; link: string; href: string };
  web: { title: string; text: string; link: string; href: string };
  contact: { title: string; before: string; after: string };
  trademark: string;
}

const TOOL = "/tools/winmail-dat-opener/";

export const MSG_EML: Record<MsgEmlLang, MsgEmlText> = {
  en: {
    label: "English",
    ogLocale: "en_US",
    title: "Open winmail.dat, .msg and .eml on iPhone: MSG/EML Viewer",
    description: "MSG/EML Viewer opens winmail.dat, Outlook messages (.msg) and .eml files on iPhone and iPad. What is free, what Pro adds, step-by-step help, privacy and contact.",
    cardDescription: "Opens winmail.dat, Outlook messages and .eml files on iPhone and iPad. Reading and saving attachments is free.",
    lead: "Opens winmail.dat, messages saved from Outlook (.msg) and saved mails (.eml) on iPhone and iPad. You read the message and take the attachments out.",
    store: "MSG/EML Viewer in the App Store",
    terms: "Free · one optional purchase, no subscription · iOS or iPadOS 17 and later · in English, German, Japanese, Korean and Simplified Chinese",
    shots: [
      "A winmail.dat opened in the app: the text of the mail and the three files that were inside",
      "An Outlook message (.msg) opened in the app, with a note that one tracker was blocked",
      "The way a mail took: results of SPF, DKIM and DMARC, and three servers with times",
    ],
    shotsLabel: "Pictures of the app (scroll sideways)",
    opens: {
      title: "What it opens",
      items: [
        { name: "winmail.dat", text: "The package Outlook sometimes sends in place of the attachments. The files inside come out under their own names." },
        { name: ".msg", text: "A single message saved from Outlook, with its text, pictures and attachments." },
        { name: ".eml", text: "A mail saved from Gmail, Apple Mail, Thunderbird and other programs. If a winmail.dat is attached, it is unpacked too." },
        { name: ".p7m", text: "Signed mail (S/MIME). You see the message and what the certificate says. The app does not check the signature, and says so." },
      ],
      not: "Encrypted mail and whole mailboxes (.pst, .ost, .mbox) do not open. The app only reads: you cannot answer or change a mail in it.",
    },
    plans: {
      title: "Free and Pro",
      free: "Free, without a limit",
      freeItems: [
        "Open all the files named above, several at once",
        "Read the message, print it or keep it as a PDF",
        "Preview, share and save every attachment, one at a time",
        "See where a mail came from: servers, times, SPF, DKIM and DMARC",
      ],
      pro: "Pro, bought once",
      proItems: [
        "Save all attachments of a mail in one step",
        "Turn a .msg into an .eml that other mail programs open",
        "Save the raw header lines as a file",
        "Open mails in separate windows on the iPad",
      ],
      price: `Pro costs US$${MSG_EML_PRO_USD} in the United States. The app shows the price for your country before you buy.`,
    },
    help: {
      title: "Step by step",
      cases: [
        {
          title: "A winmail.dat in Mail on the iPhone",
          steps: [
            "Open the mail. If the attachment shows a download arrow, tap it once.",
            "Touch and hold winmail.dat, then tap Share.",
            "Choose MSG/EML Viewer. The text of the mail opens, and the files that were packed inside are listed under it.",
            "Tap a file to look at it. The arrow beside it shares it or saves it to Files.",
          ],
          after: "Is the app missing in the list? Tap Save to Files instead, open MSG/EML Viewer, tap “Open a mail file” and choose the file there.",
        },
        {
          title: "A .msg from Outlook",
          steps: [
            "The file came as an attachment: touch and hold it in Mail and share it with MSG/EML Viewer, as above.",
            "The file is in iCloud Drive, OneDrive or another folder: open MSG/EML Viewer, tap “Open a mail file” and choose it.",
            "You have several: select them in the Files app, tap Share and choose MSG/EML Viewer. You then page through them.",
          ],
          after: "On a PC with Outlook, dragging a message to a folder makes a .msg. Send it to yourself as an attachment, or put it in a cloud folder.",
        },
        {
          title: "An .eml, a saved mail",
          steps: [
            "Open the file from Mail or from the app, in the same way as a .msg.",
            "“All headers”, under the message, shows the servers the mail passed and when. This helps when you doubt who sent it.",
          ],
          after: "Many mail programs on a computer can save a mail as .eml. In Gmail the command is “Download message”.",
        },
      ],
    },
    sender: { before: "Do mails from one person keep arriving as winmail.dat? They can turn that off in Outlook:", link: "what to tell the sender", href: `${TOOL}#sender` },
    faqTitle: "Questions",
    faqs: [
      { q: "The app is not in the list when I share a file.", a: "Swipe to the end of the row of apps and tap More. If it is not there either, save the file with Save to Files, open MSG/EML Viewer and tap “Open a mail file”." },
      { q: "The app says that my .dat file is not a winmail.dat.", a: "The ending .dat only means “data”, and many programs use it for files of their own. Those cannot be opened here. If the file came with a mail, ask the sender what made it." },
      { q: "The message looks empty.", a: "The app says why: the mail is encrypted, it consists only of attachments, or the winmail.dat holds nothing but formatting. “View Original” shows how the mail is built." },
      { q: "Why are some pictures missing?", a: "Pictures that a mail loads from the internet stay blocked, because loading them tells the sender that you opened it. If you want to see them, tap “Load images”. That counts for this one mail only." },
      { q: "Can it open encrypted mail?", a: "No. Only the recipient's key can open an encrypted mail, and the app never asks for a key. Signed mail opens." },
      { q: "I bought Pro. How do I get it on my other device?", a: "Open the settings in the app, choose MSG/EML Viewer Pro and tap “Restore Purchase”. The device must use the same Apple Account in the App Store. The purchase is not shared through Family Sharing." },
      { q: "A file does not open.", a: "If the app says that the file is damaged or incomplete, ask the sender to send it again. In other cases write to us. If the device has a mail account, the app shows a button that puts the file into a mail to us; you see the mail before you send it." },
    ],
    privacy: {
      title: "Privacy",
      text: "The app reads mail files on your device and does not send them anywhere. It has no account, no analytics and no advertising. It uses the internet to ask the App Store about the price and your purchase, and to load the pictures of a mail when you tap “Load images”.",
      link: "The full privacy policy",
      href: "/privacy/#msg-eml-viewer",
    },
    web: { title: "Without the app", text: "On a computer, or for a single file, our web page opens the same formats in the browser, free and without an upload:", link: "winmail.dat, .msg and .eml opener", href: TOOL },
    contact: { title: "Contact", before: "Write to", after: "Tell us your device, the version of iOS and what the app says. A mail file can hold private things: please do not send one unless you are free to share it." },
    trademark: "MSG/EML Viewer is made by TECHSENSE. Microsoft and Outlook are trademarks of the Microsoft group of companies; the app is not affiliated with Microsoft. iPhone, iPad and App Store are trademarks of Apple Inc.",
  },

  de: {
    label: "Deutsch",
    ogLocale: "de_DE",
    title: "winmail.dat, .msg und .eml auf dem iPhone öffnen: MSG/EML Viewer",
    description: "MSG/EML Viewer öffnet winmail.dat, Outlook-Nachrichten (.msg) und .eml auf iPhone und iPad. Was kostenlos ist, was Pro kann, Anleitungen, Datenschutz und Kontakt.",
    cardDescription: "Öffnet winmail.dat, Outlook-Nachrichten und .eml auf iPhone und iPad. Lesen und Anhänge sichern ist kostenlos.",
    lead: "Öffnet winmail.dat, aus Outlook gespeicherte Nachrichten (.msg) und gespeicherte E-Mails (.eml) auf iPhone und iPad. Sie lesen die Nachricht und holen die Anhänge heraus.",
    store: "MSG/EML Viewer im App Store",
    terms: "Kostenlos · ein freiwilliger Einmalkauf, kein Abo · ab iOS 17 und iPadOS 17 · auf Deutsch, Englisch, Japanisch, Koreanisch und vereinfachtem Chinesisch",
    shots: [
      "Eine geöffnete winmail.dat in der App: der Text der E-Mail und die drei Dateien, die darin steckten",
      "Eine Outlook-Nachricht (.msg) in der App, mit dem Hinweis, dass ein Tracker blockiert wurde",
      "Der Weg einer E-Mail: Ergebnisse von SPF, DKIM und DMARC und drei Server mit Uhrzeit",
    ],
    shotsLabel: "Bilder der App (seitlich scrollen)",
    opens: {
      title: "Was die App öffnet",
      items: [
        { name: "winmail.dat", text: "Das Paket, das Outlook manchmal anstelle der Anhänge verschickt. Die Dateien darin kommen mit ihren eigenen Namen heraus." },
        { name: ".msg", text: "Eine einzelne Nachricht, die aus Outlook gespeichert wurde, mit Text, Bildern und Anhängen." },
        { name: ".eml", text: "Eine E-Mail, die aus Gmail, Apple Mail, Thunderbird oder einem anderen Programm gespeichert wurde. Hängt eine winmail.dat daran, wird sie ebenfalls ausgepackt." },
        { name: ".p7m", text: "Signierte E-Mail (S/MIME). Sie sehen die Nachricht und die Angaben aus dem Zertifikat. Die App prüft die Signatur nicht und sagt das auch." },
      ],
      not: "Verschlüsselte E-Mails und ganze Postfächer (.pst, .ost, .mbox) lassen sich nicht öffnen. Die App liest nur: Antworten oder Ändern geht damit nicht.",
    },
    plans: {
      title: "Kostenlos und Pro",
      free: "Kostenlos, ohne Limit",
      freeItems: [
        "Alle oben genannten Dateien öffnen, auch mehrere auf einmal",
        "Die Nachricht lesen, drucken oder als PDF sichern",
        "Jeden Anhang ansehen, teilen und einzeln sichern",
        "Sehen, woher eine E-Mail kam: Server, Uhrzeiten, SPF, DKIM und DMARC",
      ],
      pro: "Pro, einmal gekauft",
      proItems: [
        "Alle Anhänge einer E-Mail in einem Schritt sichern",
        "Eine .msg in eine .eml umwandeln, die andere Mailprogramme öffnen",
        "Die originalen Kopfzeilen als Datei sichern",
        "E-Mails auf dem iPad in eigenen Fenstern öffnen",
      ],
      price: `Pro kostet in den USA ${MSG_EML_PRO_USD.replace(".", ",")} US-Dollar. Den Preis für Ihr Land zeigt die App vor dem Kauf.`,
    },
    help: {
      title: "Schritt für Schritt",
      cases: [
        {
          title: "Eine winmail.dat in Mail auf dem iPhone",
          steps: [
            "Öffnen Sie die E-Mail. Zeigt der Anhang einen Ladepfeil, tippen Sie ihn einmal an.",
            "Halten Sie den Finger auf winmail.dat und tippen Sie dann auf „Teilen“.",
            "Wählen Sie MSG/EML Viewer. Der Text der E-Mail öffnet sich, darunter stehen die Dateien, die im Paket steckten.",
            "Tippen Sie auf eine Datei, um sie anzusehen. Mit dem Pfeil daneben teilen Sie sie oder sichern sie in „Dateien“.",
          ],
          after: "Die App fehlt in der Auswahl? Tippen Sie stattdessen auf „In Dateien sichern“, öffnen Sie MSG/EML Viewer, tippen Sie auf „E-Mail-Datei öffnen“ und wählen Sie die Datei dort aus.",
        },
        {
          title: "Eine .msg aus Outlook",
          steps: [
            "Die Datei kam als Anhang: In Mail den Finger darauf halten und sie wie oben mit MSG/EML Viewer teilen.",
            "Die Datei liegt in iCloud Drive, OneDrive oder einem anderen Ordner: MSG/EML Viewer öffnen, auf „E-Mail-Datei öffnen“ tippen und sie auswählen.",
            "Es sind mehrere: In der App „Dateien“ markieren, auf „Teilen“ tippen und MSG/EML Viewer wählen. Danach blättern Sie von einer zur nächsten.",
          ],
          after: "Am PC entsteht eine .msg, wenn Sie eine Nachricht aus Outlook in einen Ordner ziehen. Schicken Sie sie sich als Anhang oder legen Sie sie in einen Cloud-Ordner.",
        },
        {
          title: "Eine .eml, also eine gespeicherte E-Mail",
          steps: [
            "Öffnen Sie die Datei aus Mail oder aus der App heraus, genau wie eine .msg.",
            "„Alle Header“ unter der Nachricht zeigt, über welche Server die E-Mail lief und wann. Das hilft, wenn Sie am Absender zweifeln.",
          ],
          after: "Viele Mailprogramme am Computer können eine E-Mail als .eml speichern. In Gmail heißt der Befehl „Nachricht herunterladen“.",
        },
      ],
    },
    sender: { before: "Kommen E-Mails von einer bestimmten Person immer wieder als winmail.dat an? In Outlook lässt sich das abstellen:", link: "Hinweise für den Absender", href: `/de${TOOL}#sender` },
    faqTitle: "Fragen",
    faqs: [
      { q: "Beim Teilen taucht die App nicht auf.", a: "Wischen Sie in der Reihe der Apps bis ans Ende und tippen Sie auf „Mehr“. Fehlt sie auch dort, sichern Sie die Datei mit „In Dateien sichern“, öffnen MSG/EML Viewer und tippen auf „E-Mail-Datei öffnen“." },
      { q: "Die App meldet, dass meine .dat-Datei keine winmail.dat ist.", a: "Die Endung .dat bedeutet nur „Daten“, und viele Programme verwenden sie für eigene Dateien. Die lassen sich hier nicht öffnen. Kam die Datei mit einer E-Mail, fragen Sie den Absender, womit sie erstellt wurde." },
      { q: "Die Nachricht sieht leer aus.", a: "Die App nennt den Grund: Die E-Mail ist verschlüsselt, sie besteht nur aus Anhängen, oder die winmail.dat enthält nur Formatierung. „Original ansehen“ zeigt, wie die E-Mail aufgebaut ist." },
      { q: "Warum fehlen Bilder?", a: "Bilder, die eine E-Mail aus dem Internet nachlädt, bleiben blockiert, denn durch das Laden erfährt der Absender, dass Sie sie geöffnet haben. Möchten Sie die Bilder sehen, tippen Sie auf „Bilder laden“. Das gilt nur für diese eine E-Mail." },
      { q: "Öffnet die App verschlüsselte E-Mails?", a: "Nein. Eine verschlüsselte E-Mail lässt sich nur mit dem Schlüssel des Empfängers öffnen, und die App fragt nie nach einem Schlüssel. Signierte E-Mails öffnen sich." },
      { q: "Ich habe Pro gekauft. Wie bekomme ich es auf mein anderes Gerät?", a: "Öffnen Sie in der App die Einstellungen, wählen Sie MSG/EML Viewer Pro und tippen Sie auf „Kauf wiederherstellen“. Das Gerät muss im App Store denselben Apple Account verwenden. Über die Familienfreigabe wird der Kauf nicht geteilt." },
      { q: "Eine Datei lässt sich nicht öffnen.", a: "Meldet die App, dass die Datei beschädigt oder unvollständig ist, bitten Sie den Absender, sie noch einmal zu schicken. In anderen Fällen schreiben Sie uns. Ist auf dem Gerät ein Mail-Account eingerichtet, zeigt die App eine Taste, die die Datei an eine E-Mail an uns hängt; Sie sehen die E-Mail, bevor Sie sie senden." },
    ],
    privacy: {
      title: "Datenschutz",
      text: "Die App liest E-Mail-Dateien auf Ihrem Gerät und schickt sie nirgendwohin. Es gibt kein Konto, keine Analyse und keine Werbung. Ins Internet geht sie, um beim App Store den Preis und Ihren Kauf abzufragen, und um die Bilder einer E-Mail zu laden, wenn Sie auf „Bilder laden“ tippen.",
      link: "Die vollständige Datenschutzerklärung",
      href: "/de/privacy/#msg-eml-viewer",
    },
    web: { title: "Ohne die App", text: "Am Computer oder für eine einzelne Datei öffnet unsere Webseite dieselben Formate im Browser, kostenlos und ohne Upload:", link: "winmail.dat, .msg und .eml online öffnen", href: `/de${TOOL}` },
    contact: { title: "Kontakt", before: "Schreiben Sie an", after: "Nennen Sie uns Ihr Gerät, die iOS-Version und die Meldung der App. Eine E-Mail-Datei kann Privates enthalten: Bitte schicken Sie nur Dateien, die Sie weitergeben dürfen." },
    trademark: "MSG/EML Viewer wird von TECHSENSE entwickelt. Microsoft und Outlook sind Marken der Microsoft-Unternehmensgruppe; die App steht in keiner Verbindung zu Microsoft. iPhone, iPad und App Store sind Marken der Apple Inc.",
  },

  ja: {
    label: "日本語",
    ogLocale: "ja_JP",
    title: "iPhoneでwinmail.dat・.msg・.emlを開くアプリ｜MSG/EML Viewer",
    description: "MSG/EML Viewerは、winmail.dat、Outlookのメール（.msg）、.emlファイルをiPhoneとiPadで開くアプリです。無料の範囲とPro、開き方の手順、プライバシー、お問い合わせ先。",
    cardDescription: "winmail.dat、Outlookのメール、.emlをiPhoneとiPadで開くアプリ。閲覧と添付ファイルの保存は無料です。",
    lead: "winmail.dat、Outlookから保存したメール（.msg）、保存されたメール（.eml）をiPhoneとiPadで開くアプリです。本文を読み、添付ファイルを取り出せます。",
    store: "App Storeで見る",
    terms: "無料・任意の買い切り1つ、サブスクなし・iOS 17／iPadOS 17以降・日本語、英語、ドイツ語、韓国語、簡体字中国語",
    shots: [
      "アプリで開いたwinmail.dat。メールの本文と、中に入っていた3つのファイルが並んでいる",
      "アプリで開いたOutlookのメール（.msg）。トラッカーを1件ブロックしたという案内が出ている",
      "メールが通った経路。SPF・DKIM・DMARCの結果と、3つのサーバの時刻が並んでいる",
    ],
    shotsLabel: "アプリの画面（横にスクロールできます）",
    opens: {
      title: "開けるファイル",
      items: [
        { name: "winmail.dat", text: "Outlookが添付ファイルの代わりに送ることがある、1つにまとめられたファイルです。中のファイルを元の名前で取り出せます。" },
        { name: ".msg", text: "Outlookから保存した1通のメールです。本文、画像、添付ファイルを表示します。" },
        { name: ".eml", text: "Gmail、Appleのメール、Thunderbirdなどから保存したメールです。winmail.datが付いていれば、それも展開します。" },
        { name: ".p7m", text: "署名付きメール（S/MIME）です。本文と、証明書に書かれた内容を表示します。署名の検証はしません。画面にもそう表示します。" },
      ],
      not: "暗号化されたメールと、メールボックス全体のファイル（.pst、.ost、.mbox）は開けません。読むためのアプリなので、返信や編集はできません。",
    },
    plans: {
      title: "無料でできることとPro",
      free: "無料（回数の制限なし）",
      freeItems: [
        "上のファイルをすべて開く。複数まとめて開くこともできます",
        "本文を読む、プリントする、PDFで保存する",
        "添付ファイルをプレビューし、1つずつ共有・保存する",
        "メールの経路を見る（サーバ、時刻、SPF・DKIM・DMARC）",
      ],
      pro: "Pro（買い切り）",
      proItems: [
        "メールの添付ファイルを一度にすべて保存する",
        ".msgを、ほかのメールソフトで開ける.emlに変換する",
        "ヘッダの原文をファイルに保存する",
        "iPadで、メールを別々のウインドウで開く",
      ],
      price: `Proの価格は、アメリカでは${MSG_EML_PRO_USD}ドルです。お住まいの国の価格は、購入の前にアプリに表示されます。`,
    },
    help: {
      title: "開き方の手順",
      cases: [
        {
          title: "iPhoneの「メール」に届いたwinmail.dat",
          steps: [
            "メールを開きます。添付ファイルにダウンロードの矢印が出ていれば、一度タップします。",
            "winmail.datを長押しして、「共有」をタップします。",
            "MSG/EML Viewerを選びます。メールの本文が開き、その下に、中に入っていたファイルが並びます。",
            "ファイルをタップすると中身を見られます。右の矢印から、共有や“ファイル”への保存ができます。",
          ],
          after: "一覧にアプリがないときは、「“ファイル”に保存」を選んでください。次にMSG/EML Viewerを開き、「メールファイルを開く」からそのファイルを選びます。",
        },
        {
          title: "Outlookの.msg",
          steps: [
            "添付ファイルで届いたとき：「メール」で長押しし、上と同じようにMSG/EML Viewerへ共有します。",
            "iCloud DriveやOneDriveなどのフォルダにあるとき：MSG/EML Viewerを開き、「メールファイルを開く」から選びます。",
            "いくつもあるとき：「ファイル」アプリでまとめて選び、「共有」からMSG/EML Viewerを選びます。前後に切り替えながら読めます。",
          ],
          after: "パソコンのOutlookでメールをフォルダへドラッグすると、.msgファイルができます。自分あてに添付して送るか、クラウドのフォルダに入れてください。",
        },
        {
          title: "保存されたメール（.eml）",
          steps: [
            "「メール」から、またはアプリの中から、.msgと同じ手順で開きます。",
            "本文の下の「すべてのヘッダ」で、メールが通ったサーバと時刻を確認できます。差出人が本物か気になるときに役立ちます。",
          ],
          after: "パソコンのメールソフトの多くは、メールを.emlで保存できます。Gmailでは「メッセージをダウンロード」です。",
        },
      ],
    },
    sender: { before: "同じ人からのメールが何度もwinmail.datになるときは、相手がOutlookの設定で止められます。", link: "送信者に伝える内容（英語）", href: `${TOOL}#sender` },
    faqTitle: "よくある質問",
    faqs: [
      { q: "共有の一覧にアプリが出てきません", a: "アプリの列を最後までスワイプし、「その他」をタップしてください。そこにもないときは、「“ファイル”に保存」で保存し、MSG/EML Viewerの「メールファイルを開く」から選んでください。" },
      { q: "「winmail.dat ファイルではありません」と表示されます", a: ".datは「データ」という意味の拡張子で、多くのソフトが独自のファイルに使っています。そうしたファイルは開けません。メールに付いてきたものなら、何で作ったファイルか、送った人に聞いてください。" },
      { q: "メールの中身が空に見えます", a: "理由がアプリに表示されます。暗号化されている、添付ファイルだけのメールである、winmail.datに書式の情報しか入っていない、のどれかです。「元の内容を見る」で、メールの構造を確認できます。" },
      { q: "表示されない画像があります", a: "メールがインターネットから読み込む画像は、ブロックしています。読み込むと、メールを開いたことが差出人に伝わるためです。見たいときは「画像を読み込む」をタップしてください。そのメールだけに適用されます。" },
      { q: "暗号化されたメールは開けますか？", a: "いいえ。暗号化されたメールは受信者の鍵でしか開けません。このアプリが鍵を求めることはありません。署名だけのメールは開けます。" },
      { q: "購入したProを、別の端末でも使うには？", a: "アプリの設定で「MSG/EML Viewer Pro」を選び、「購入を復元」をタップしてください。App Storeで同じApple Accountを使っている必要があります。ファミリー共有の対象ではありません。" },
      { q: "ファイルが開けません", a: "ファイルが壊れている、または途中で切れていると表示されたら、もう一度送ってもらってください。それ以外のときは、お問い合わせください。端末にメールアカウントが設定されていれば、アプリのボタンから、ファイルを付けたメールの下書きを作れます。内容を確認してから送信できます。" },
    ],
    privacy: {
      title: "プライバシー",
      text: "メールファイルは端末の中で読み取り、どこにも送信しません。アカウント、利用状況の分析、広告はありません。通信するのは、価格と購入の状況をApp Storeに問い合わせるときと、「画像を読み込む」をタップしてメールの画像を読み込むときです。",
      link: "プライバシーポリシーの全文",
      href: "/ja/privacy/#msg-eml-viewer",
    },
    web: { title: "アプリを使わない場合", text: "パソコンで開くときや、1つだけ開きたいときは、同じ形式のファイルをブラウザで開けるページがあります。無料で、アップロードもしません（説明は英語、操作画面は日本語に対応）。", link: "winmail.dat・.msg・.emlを開くページ", href: TOOL },
    contact: { title: "お問い合わせ", before: "メールアドレス：", after: "お使いの機種、iOSのバージョン、アプリに表示された内容をお書きください。日本語で大丈夫です。メールファイルには個人的な内容が含まれることがあります。人に見せてよいものだけをお送りください。" },
    trademark: "MSG/EML ViewerはTECHSENSEが開発しています。MicrosoftおよびOutlookはMicrosoftグループの商標です。このアプリはMicrosoftとは関係ありません。iPhone、iPad、App StoreはApple Inc.の商標です。",
  },

  fr: {
    label: "Français",
    ogLocale: "fr_FR",
    title: "Ouvrir winmail.dat, .msg et .eml sur iPhone : MSG/EML Viewer",
    description: "MSG/EML Viewer ouvre les fichiers winmail.dat, les messages Outlook (.msg) et les .eml sur iPhone et iPad. Ce qui est gratuit, ce qu'ajoute Pro, l'aide pas à pas, la confidentialité et le contact.",
    cardDescription: "Ouvre winmail.dat, les messages Outlook et les .eml sur iPhone et iPad. Lire et enregistrer les pièces jointes est gratuit.",
    lead: "Ouvre les fichiers winmail.dat, les messages enregistrés depuis Outlook (.msg) et les e-mails enregistrés (.eml) sur iPhone et iPad. Vous lisez le message et récupérez les pièces jointes.",
    store: "MSG/EML Viewer dans l'App Store",
    terms: "Gratuit · un seul achat facultatif, sans abonnement · iOS 17 ou iPadOS 17 et versions ultérieures · l'app est en anglais, pas encore en français",
    shots: [
      "Un winmail.dat ouvert dans l'app\u00a0: le texte de l'e-mail et les trois fichiers qu'il contenait",
      "Un message Outlook (.msg) ouvert dans l'app, qui signale qu'un traceur a été bloqué",
      "Le trajet d'un e-mail\u00a0: résultats SPF, DKIM et DMARC, et trois serveurs avec l'heure",
    ],
    shotsLabel: "Images de l'app (défilement horizontal)",
    opens: {
      title: "Ce que l'app ouvre",
      items: [
        { name: "winmail.dat", text: "Le paquet qu'Outlook envoie parfois à la place des pièces jointes. Les fichiers qu'il contient en ressortent avec leur propre nom." },
        { name: ".msg", text: "Un message enregistré depuis Outlook, avec son texte, ses images et ses pièces jointes." },
        { name: ".eml", text: "Un e-mail enregistré depuis Gmail, Mail d'Apple, Thunderbird ou un autre logiciel. Si un winmail.dat y est joint, il est décompressé aussi." },
        { name: ".p7m", text: "Un e-mail signé (S/MIME). Vous voyez le message et ce qu'indique le certificat. L'app ne vérifie pas la signature, et elle le dit." },
      ],
      not: "Les e-mails chiffrés et les boîtes aux lettres entières (.pst, .ost, .mbox) ne s'ouvrent pas. L'app sert seulement à lire\u00a0: on ne peut ni répondre ni modifier un e-mail.",
    },
    plans: {
      title: "Gratuit et Pro",
      free: "Gratuit, sans limite",
      freeItems: [
        "Ouvrir tous les fichiers cités plus haut, même plusieurs à la fois",
        "Lire le message, l'imprimer ou le garder en PDF",
        "Afficher, partager et enregistrer chaque pièce jointe, une par une",
        "Voir d'où vient un e-mail\u00a0: serveurs, heures, SPF, DKIM et DMARC",
      ],
      pro: "Pro, à acheter une seule fois",
      proItems: [
        "Enregistrer toutes les pièces jointes d'un e-mail en une fois",
        "Convertir un .msg en .eml, que d'autres logiciels de messagerie ouvrent",
        "Enregistrer les en-têtes d'origine dans un fichier",
        "Ouvrir des e-mails dans des fenêtres séparées sur iPad",
      ],
      price: `Pro coûte ${MSG_EML_PRO_USD.replace(".", ",")} $ aux États-Unis. L'app affiche le prix pour votre pays avant l'achat.`,
    },
    help: {
      title: "Pas à pas",
      cases: [
        {
          title: "Un winmail.dat reçu dans Mail sur l'iPhone",
          steps: [
            "Ouvrez l'e-mail. Si la pièce jointe affiche une flèche de téléchargement, touchez-la une fois.",
            "Gardez le doigt sur winmail.dat, puis touchez «\u00a0Partager\u00a0».",
            "Choisissez MSG/EML Viewer. Le texte de l'e-mail s'ouvre et les fichiers contenus dans le paquet sont listés en dessous.",
            "Touchez un fichier pour le voir. La flèche à côté permet de le partager ou de l'enregistrer dans Fichiers.",
          ],
          after: "L'app n'est pas dans la liste\u00a0? Touchez «\u00a0Enregistrer dans Fichiers\u00a0», ouvrez MSG/EML Viewer, touchez «\u00a0Open a mail file\u00a0» et choisissez le fichier.",
        },
        {
          title: "Un .msg venu d'Outlook",
          steps: [
            "Le fichier est une pièce jointe\u00a0: gardez le doigt dessus dans Mail et partagez-le avec MSG/EML Viewer, comme ci-dessus.",
            "Le fichier est dans iCloud Drive, OneDrive ou un autre dossier\u00a0: ouvrez MSG/EML Viewer, touchez «\u00a0Open a mail file\u00a0» et choisissez-le.",
            "Il y en a plusieurs\u00a0: sélectionnez-les dans l'app Fichiers, touchez «\u00a0Partager\u00a0» et choisissez MSG/EML Viewer. Vous passez ensuite de l'un à l'autre.",
          ],
          after: "Sur un PC, faire glisser un message d'Outlook vers un dossier crée un .msg. Envoyez-le-vous en pièce jointe ou placez-le dans un dossier du cloud.",
        },
        {
          title: "Un .eml, c'est-à-dire un e-mail enregistré",
          steps: [
            "Ouvrez le fichier depuis Mail ou depuis l'app, comme un .msg.",
            "«\u00a0All headers\u00a0», sous le message, montre les serveurs traversés et l'heure de passage. C'est utile quand vous doutez de l'expéditeur.",
          ],
          after: "Sur ordinateur, beaucoup de logiciels de messagerie enregistrent un e-mail au format .eml. Dans Gmail, la commande s'appelle «\u00a0Télécharger le message\u00a0».",
        },
      ],
    },
    sender: { before: "Les e-mails d'une même personne arrivent toujours en winmail.dat\u00a0? Elle peut l'éviter dans les réglages d'Outlook\u00a0:", link: "que dire à l'expéditeur (en anglais)", href: `${TOOL}#sender` },
    faqTitle: "Questions",
    faqs: [
      { q: "L'app n'apparaît pas quand je partage un fichier.", a: "Faites défiler la rangée d'apps jusqu'au bout et touchez «\u00a0Plus\u00a0». Si elle n'y est pas non plus, enregistrez le fichier avec «\u00a0Enregistrer dans Fichiers\u00a0», ouvrez MSG/EML Viewer et touchez «\u00a0Open a mail file\u00a0»." },
      { q: "L'app dit que mon fichier .dat n'est pas un winmail.dat.", a: "L'extension .dat veut seulement dire «\u00a0données\u00a0», et beaucoup de logiciels l'emploient pour leurs propres fichiers. Ceux-là ne s'ouvrent pas ici. Si le fichier est arrivé par e-mail, demandez à l'expéditeur avec quoi il l'a créé." },
      { q: "Le message semble vide.", a: "L'app indique pourquoi\u00a0: l'e-mail est chiffré, il ne contient que des pièces jointes, ou le winmail.dat ne contient que de la mise en forme. «\u00a0View Original\u00a0» montre comment l'e-mail est construit." },
      { q: "Pourquoi manque-t-il des images\u00a0?", a: "Les images qu'un e-mail charge depuis Internet restent bloquées, car leur chargement apprend à l'expéditeur que vous l'avez ouvert. Pour les voir, touchez «\u00a0Load images\u00a0». Cela ne vaut que pour cet e-mail." },
      { q: "L'app ouvre-t-elle les e-mails chiffrés\u00a0?", a: "Non. Seule la clé du destinataire ouvre un e-mail chiffré, et l'app ne demande jamais de clé. Les e-mails signés s'ouvrent." },
      { q: "J'ai acheté Pro. Comment l'avoir sur mon autre appareil\u00a0?", a: "Ouvrez les réglages de l'app, choisissez MSG/EML Viewer Pro et touchez «\u00a0Restore Purchase\u00a0». L'appareil doit utiliser le même compte Apple dans l'App Store. L'achat n'est pas inclus dans le partage familial." },
      { q: "Un fichier ne s'ouvre pas.", a: "Si l'app indique que le fichier est abîmé ou incomplet, demandez à l'expéditeur de le renvoyer. Dans les autres cas, écrivez-nous. Si un compte de messagerie est configuré sur l'appareil, un bouton de l'app joint le fichier à un e-mail qui nous est adressé\u00a0; vous voyez cet e-mail avant de l'envoyer." },
    ],
    privacy: {
      title: "Confidentialité",
      text: "L'app lit les e-mails sur votre appareil et ne les envoie nulle part. Il n'y a ni compte, ni mesure d'audience, ni publicité. Elle utilise Internet pour demander à l'App Store le prix et l'état de votre achat, et pour charger les images d'un e-mail quand vous touchez «\u00a0Load images\u00a0».",
      link: "La politique de confidentialité complète (en anglais)",
      href: "/privacy/#msg-eml-viewer",
    },
    web: { title: "Sans l'app", text: "Sur un ordinateur, ou pour un seul fichier, notre page web ouvre les mêmes formats dans le navigateur, gratuitement et sans envoi de fichier. Elle est en anglais\u00a0:", link: "ouvrir winmail.dat, .msg et .eml en ligne", href: TOOL },
    contact: { title: "Contact", before: "Écrivez à", after: "Indiquez votre appareil, la version d'iOS et le message affiché par l'app. Nous répondons en anglais. Un e-mail enregistré peut contenir des informations privées\u00a0: n'envoyez que des fichiers que vous avez le droit de partager." },
    trademark: "MSG/EML Viewer est développé par TECHSENSE. Microsoft et Outlook sont des marques du groupe Microsoft\u00a0; l'app n'a aucun lien avec Microsoft. iPhone, iPad et App Store sont des marques d'Apple Inc.",
  },

  it: {
    label: "Italiano",
    ogLocale: "it_IT",
    title: "Aprire winmail.dat, .msg ed .eml su iPhone: MSG/EML Viewer",
    description: "MSG/EML Viewer apre i file winmail.dat, i messaggi di Outlook (.msg) e i file .eml su iPhone e iPad. Che cosa è gratis, che cosa aggiunge Pro, guida passo passo, privacy e contatti.",
    cardDescription: "Apre winmail.dat, messaggi di Outlook e file .eml su iPhone e iPad. Leggere e salvare gli allegati è gratis.",
    lead: "Apre i file winmail.dat, i messaggi salvati da Outlook (.msg) e le email salvate (.eml) su iPhone e iPad. Leggi il messaggio e recuperi gli allegati.",
    store: "MSG/EML Viewer nell'App Store",
    terms: "Gratis · un solo acquisto facoltativo, nessun abbonamento · iOS 17 o iPadOS 17 e versioni successive · l'app è in inglese, non ancora in italiano",
    shots: [
      "Un winmail.dat aperto nell'app: il testo dell'email e i tre file che conteneva",
      "Un messaggio di Outlook (.msg) aperto nell'app, con l'avviso che un tracker è stato bloccato",
      "Il percorso di un'email: risultati di SPF, DKIM e DMARC e tre server con l'ora",
    ],
    shotsLabel: "Immagini dell'app (scorri di lato)",
    opens: {
      title: "Che cosa apre",
      items: [
        { name: "winmail.dat", text: "Il pacchetto che Outlook a volte invia al posto degli allegati. I file al suo interno escono con il loro nome." },
        { name: ".msg", text: "Un singolo messaggio salvato da Outlook, con testo, immagini e allegati." },
        { name: ".eml", text: "Un'email salvata da Gmail, da Mail di Apple, da Thunderbird o da un altro programma. Se ha in allegato un winmail.dat, viene aperto anche quello." },
        { name: ".p7m", text: "Un'email firmata (S/MIME). Vedi il messaggio e i dati riportati nel certificato. L'app non verifica la firma, e lo dice." },
      ],
      not: "Le email cifrate e le caselle di posta intere (.pst, .ost, .mbox) non si aprono. L'app serve solo a leggere: non puoi rispondere né modificare un'email.",
    },
    plans: {
      title: "Gratis e Pro",
      free: "Gratis, senza limiti",
      freeItems: [
        "Aprire tutti i file elencati sopra, anche più di uno alla volta",
        "Leggere il messaggio, stamparlo o conservarlo in PDF",
        "Vedere, condividere e salvare ogni allegato, uno alla volta",
        "Vedere da dove arriva un'email: server, orari, SPF, DKIM e DMARC",
      ],
      pro: "Pro, si compra una volta sola",
      proItems: [
        "Salvare tutti gli allegati di un'email in un solo passaggio",
        "Convertire un .msg in .eml, che altri programmi di posta aprono",
        "Salvare in un file le intestazioni originali",
        "Aprire le email in finestre separate su iPad",
      ],
      price: `Negli Stati Uniti Pro costa ${MSG_EML_PRO_USD.replace(".", ",")} dollari. L'app mostra il prezzo per il tuo Paese prima dell'acquisto.`,
    },
    help: {
      title: "Passo passo",
      cases: [
        {
          title: "Un winmail.dat arrivato in Mail su iPhone",
          steps: [
            "Apri l'email. Se l'allegato mostra una freccia per il download, toccalo una volta.",
            "Tieni premuto winmail.dat, poi tocca «Condividi».",
            "Scegli MSG/EML Viewer. Si apre il testo dell'email e sotto trovi l'elenco dei file contenuti nel pacchetto.",
            "Tocca un file per vederlo. Con la freccia accanto lo condividi o lo salvi in File.",
          ],
          after: "L'app non compare nell'elenco? Tocca «Salva su File», apri MSG/EML Viewer, tocca «Open a mail file» e scegli il file.",
        },
        {
          title: "Un .msg di Outlook",
          steps: [
            "Il file è un allegato: tienilo premuto in Mail e condividilo con MSG/EML Viewer, come sopra.",
            "Il file è in iCloud Drive, OneDrive o in un'altra cartella: apri MSG/EML Viewer, tocca «Open a mail file» e sceglilo.",
            "Sono più di uno: selezionali nell'app File, tocca «Condividi» e scegli MSG/EML Viewer. Poi passi dall'uno all'altro.",
          ],
          after: "Su un PC, trascinando un messaggio da Outlook in una cartella si crea un .msg. Invialo a te stesso come allegato o mettilo in una cartella sul cloud.",
        },
        {
          title: "Un .eml, cioè un'email salvata",
          steps: [
            "Apri il file da Mail o dall'app, come faresti con un .msg.",
            "«All headers», sotto il messaggio, mostra i server attraversati e gli orari. È utile quando hai dubbi sul mittente.",
          ],
          after: "Su un computer molti programmi di posta salvano un'email come .eml. In Gmail il comando è «Scarica messaggio».",
        },
      ],
    },
    sender: { before: "Le email di una stessa persona arrivano sempre come winmail.dat? Può evitarlo nelle impostazioni di Outlook:", link: "che cosa dire al mittente (in inglese)", href: `${TOOL}#sender` },
    faqTitle: "Domande",
    faqs: [
      { q: "L'app non compare quando condivido un file.", a: "Scorri la fila delle app fino in fondo e tocca «Altro». Se non c'è nemmeno lì, salva il file con «Salva su File», apri MSG/EML Viewer e tocca «Open a mail file»." },
      { q: "L'app dice che il mio file .dat non è un winmail.dat.", a: "L'estensione .dat significa solo «dati» e molti programmi la usano per file propri, che qui non si aprono. Se il file è arrivato con un'email, chiedi al mittente con che cosa lo ha creato." },
      { q: "Il messaggio sembra vuoto.", a: "L'app spiega il motivo: l'email è cifrata, contiene solo allegati oppure il winmail.dat contiene solo la formattazione. «View Original» mostra com'è composta l'email." },
      { q: "Perché mancano alcune immagini?", a: "Le immagini che un'email carica da Internet restano bloccate, perché caricandole il mittente viene a sapere che l'hai aperta. Se vuoi vederle, tocca «Load images». Vale solo per quell'email." },
      { q: "Apre le email cifrate?", a: "No. Un'email cifrata si apre solo con la chiave del destinatario, e l'app non chiede mai una chiave. Le email firmate si aprono." },
      { q: "Ho comprato Pro. Come lo uso sull'altro dispositivo?", a: "Apri le impostazioni dell'app, scegli MSG/EML Viewer Pro e tocca «Restore Purchase». Il dispositivo deve usare lo stesso Apple Account nell'App Store. L'acquisto non è incluso in «In famiglia»." },
      { q: "Un file non si apre.", a: "Se l'app dice che il file è danneggiato o incompleto, chiedi al mittente di inviarlo di nuovo. Negli altri casi scrivici. Se sul dispositivo è configurato un account di posta, un pulsante dell'app allega il file a un'email per noi; la vedi prima di inviarla." },
    ],
    privacy: {
      title: "Privacy",
      text: "L'app legge le email sul tuo dispositivo e non le invia da nessuna parte. Non ci sono account, statistiche d'uso o pubblicità. Usa Internet per chiedere all'App Store il prezzo e lo stato del tuo acquisto, e per caricare le immagini di un'email quando tocchi «Load images».",
      link: "L'informativa completa sulla privacy (in inglese)",
      href: "/privacy/#msg-eml-viewer",
    },
    web: { title: "Senza l'app", text: "Su un computer, o per un solo file, la nostra pagina web apre gli stessi formati nel browser, gratis e senza caricare il file su un server. È in inglese:", link: "aprire winmail.dat, .msg ed .eml online", href: TOOL },
    contact: { title: "Contatti", before: "Scrivi a", after: "Indica il dispositivo, la versione di iOS e il messaggio mostrato dall'app. Rispondiamo in inglese. Un'email salvata può contenere dati privati: invia solo file che puoi condividere." },
    trademark: "MSG/EML Viewer è sviluppata da TECHSENSE. Microsoft e Outlook sono marchi del gruppo Microsoft; l'app non è affiliata a Microsoft. iPhone, iPad e App Store sono marchi di Apple Inc.",
  },

  es: {
    label: "Español",
    ogLocale: "es_ES",
    title: "Abrir winmail.dat, .msg y .eml en el iPhone: MSG/EML Viewer",
    description: "MSG/EML Viewer abre archivos winmail.dat, mensajes de Outlook (.msg) y archivos .eml en el iPhone y el iPad. Qué es gratis, qué añade Pro, ayuda paso a paso, privacidad y contacto.",
    cardDescription: "Abre winmail.dat, mensajes de Outlook y archivos .eml en el iPhone y el iPad. Leer y guardar los adjuntos es gratis.",
    lead: "Abre archivos winmail.dat, mensajes guardados desde Outlook (.msg) y correos guardados (.eml) en el iPhone y el iPad. Puedes leer el mensaje y sacar los adjuntos.",
    store: "MSG/EML Viewer en el App Store",
    terms: "Gratis · una sola compra opcional, sin suscripción · iOS 17 o iPadOS 17 y versiones posteriores · la app está en inglés, todavía no en español",
    shots: [
      "Un winmail.dat abierto en la app: el texto del correo y los tres archivos que contenía",
      "Un mensaje de Outlook (.msg) abierto en la app, con el aviso de que se bloqueó un rastreador",
      "El recorrido de un correo: resultados de SPF, DKIM y DMARC, y tres servidores con la hora",
    ],
    shotsLabel: "Imágenes de la app (desliza hacia los lados)",
    opens: {
      title: "Qué abre",
      items: [
        { name: "winmail.dat", text: "El paquete que Outlook envía a veces en lugar de los adjuntos. Los archivos que contiene salen con su propio nombre." },
        { name: ".msg", text: "Un solo mensaje guardado desde Outlook, con su texto, sus imágenes y sus adjuntos." },
        { name: ".eml", text: "Un correo guardado desde Gmail, Mail de Apple, Thunderbird u otro programa. Si lleva adjunto un winmail.dat, también se desempaqueta." },
        { name: ".p7m", text: "Un correo firmado (S/MIME). Ves el mensaje y lo que dice el certificado. La app no comprueba la firma, y así lo indica." },
      ],
      not: "No abre correos cifrados ni buzones enteros (.pst, .ost, .mbox). La app solo sirve para leer: no permite responder ni modificar un correo.",
    },
    plans: {
      title: "Gratis y Pro",
      free: "Gratis, sin límite",
      freeItems: [
        "Abrir todos los archivos mencionados, también varios a la vez",
        "Leer el mensaje, imprimirlo o guardarlo como PDF",
        "Ver, compartir y guardar cada adjunto, de uno en uno",
        "Ver de dónde viene un correo: servidores, horas, SPF, DKIM y DMARC",
      ],
      pro: "Pro, se compra una sola vez",
      proItems: [
        "Guardar todos los adjuntos de un correo en un solo paso",
        "Convertir un .msg en .eml, que otros programas de correo abren",
        "Guardar en un archivo las cabeceras originales",
        "Abrir correos en ventanas separadas en el iPad",
      ],
      price: `Pro cuesta ${MSG_EML_PRO_USD.replace(".", ",")} dólares en Estados Unidos. La app muestra el precio de tu país antes de comprar.`,
    },
    help: {
      title: "Paso a paso",
      cases: [
        {
          title: "Un winmail.dat en Mail del iPhone",
          steps: [
            "Abre el correo. Si el adjunto muestra una flecha de descarga, tócalo una vez.",
            "Mantén pulsado winmail.dat y toca «Compartir».",
            "Elige MSG/EML Viewer. Se abre el texto del correo y debajo aparecen los archivos que venían en el paquete.",
            "Toca un archivo para verlo. Con la flecha de al lado lo compartes o lo guardas en Archivos.",
          ],
          after: "¿La app no aparece en la lista? Toca «Guardar en Archivos», abre MSG/EML Viewer, toca «Open a mail file» y elige el archivo.",
        },
        {
          title: "Un .msg de Outlook",
          steps: [
            "El archivo llegó como adjunto: mantenlo pulsado en Mail y compártelo con MSG/EML Viewer, como arriba.",
            "El archivo está en iCloud Drive, OneDrive u otra carpeta: abre MSG/EML Viewer, toca «Open a mail file» y elígelo.",
            "Son varios: selecciónalos en la app Archivos, toca «Compartir» y elige MSG/EML Viewer. Después pasas de uno a otro.",
          ],
          after: "En un PC, al arrastrar un mensaje de Outlook a una carpeta se crea un .msg. Envíatelo como adjunto o ponlo en una carpeta en la nube.",
        },
        {
          title: "Un .eml, es decir, un correo guardado",
          steps: [
            "Abre el archivo desde Mail o desde la app, igual que un .msg.",
            "«All headers», debajo del mensaje, muestra por qué servidores pasó el correo y a qué hora. Ayuda cuando dudas del remitente.",
          ],
          after: "En un ordenador, muchos programas de correo guardan un mensaje como .eml. En Gmail la opción es «Descargar mensaje».",
        },
      ],
    },
    sender: { before: "¿Los correos de una misma persona llegan siempre como winmail.dat? Puede evitarlo en los ajustes de Outlook:", link: "qué decirle al remitente (en inglés)", href: `${TOOL}#sender` },
    faqTitle: "Preguntas",
    faqs: [
      { q: "La app no aparece al compartir un archivo.", a: "Desliza la fila de apps hasta el final y toca «Más». Si tampoco está ahí, guarda el archivo con «Guardar en Archivos», abre MSG/EML Viewer y toca «Open a mail file»." },
      { q: "La app dice que mi archivo .dat no es un winmail.dat.", a: "La extensión .dat solo significa «datos», y muchos programas la usan para archivos propios que aquí no se pueden abrir. Si el archivo llegó con un correo, pregunta al remitente con qué lo creó." },
      { q: "El mensaje parece vacío.", a: "La app indica el motivo: el correo está cifrado, solo tiene adjuntos o el winmail.dat solo contiene formato. «View Original» muestra cómo está formado el correo." },
      { q: "¿Por qué faltan imágenes?", a: "Las imágenes que un correo carga de Internet quedan bloqueadas, porque al cargarlas el remitente sabe que lo has abierto. Si quieres verlas, toca «Load images». Solo vale para ese correo." },
      { q: "¿Abre correos cifrados?", a: "No. Un correo cifrado solo se abre con la clave del destinatario, y la app nunca pide una clave. Los correos firmados sí se abren." },
      { q: "He comprado Pro. ¿Cómo lo uso en mi otro dispositivo?", a: "Abre los ajustes de la app, elige MSG/EML Viewer Pro y toca «Restore Purchase». El dispositivo debe usar la misma cuenta de Apple en el App Store. La compra no se comparte con «En familia»." },
      { q: "Un archivo no se abre.", a: "Si la app dice que el archivo está dañado o incompleto, pide al remitente que lo envíe otra vez. En los demás casos, escríbenos. Si el dispositivo tiene una cuenta de correo, un botón de la app adjunta el archivo a un correo para nosotros; lo ves antes de enviarlo." },
    ],
    privacy: {
      title: "Privacidad",
      text: "La app lee los correos en tu dispositivo y no los envía a ninguna parte. No hay cuenta, ni estadísticas de uso, ni publicidad. Usa Internet para preguntar al App Store el precio y el estado de tu compra, y para cargar las imágenes de un correo cuando tocas «Load images».",
      link: "La política de privacidad completa (en inglés)",
      href: "/privacy/#msg-eml-viewer",
    },
    web: { title: "Sin la app", text: "En un ordenador, o para un solo archivo, nuestra página web abre los mismos formatos en el navegador, gratis y sin subir el archivo. Está en inglés:", link: "abrir winmail.dat, .msg y .eml en línea", href: TOOL },
    contact: { title: "Contacto", before: "Escribe a", after: "Indica tu dispositivo, la versión de iOS y lo que dice la app. Respondemos en inglés. Un correo guardado puede contener datos privados: envía solo archivos que puedas compartir." },
    trademark: "MSG/EML Viewer es un producto de TECHSENSE. Microsoft y Outlook son marcas del grupo de empresas Microsoft; la app no está afiliada a Microsoft. iPhone, iPad y App Store son marcas de Apple Inc.",
  },
};
