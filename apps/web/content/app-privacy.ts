import type { SiteLocale } from "@/content/i18n";

// The part of /privacy/ about the iPhone and iPad app MSG/EML Viewer. The App
// Store and the app itself link to /privacy for it. Each sentence was checked
// against the app's code, version 1.1.1 (build 9), on 2026-12-24: change it
// when the app changes.

export interface AppPrivacy {
  heading: string;
  body: string;
  sections: { heading: string; body: string }[];
}

export const MSG_EML_PRIVACY: Record<SiteLocale, AppPrivacy> = {
  en: {
    heading: "Our app MSG/EML Viewer (iPhone and iPad)",
    body: "The app collects no data. It has no account, no analytics and no advertising. The mail files you open are read on your device; the app does not send them to us or to anyone else.",
    sections: [
      { heading: "The internet: the App Store", body: "When the app starts and on the page about Pro, it asks Apple what Pro costs and whether you have bought it, and it contacts Apple when you buy or restore. Apple handles the payment. We receive sales totals, but no name, address or payment details." },
      { heading: "The internet: pictures and links in a mail", body: "A mail can name pictures that lie on the internet. The app does not load them until you tap “Load images” in that mail. It then fetches them from the servers named in the mail, without cookies. As with any website, those servers see your IP address and the time, so the sender can learn that you opened the mail. The pictures are not kept, and the next time you open the mail they are blocked again. If you tap a link, the app asks first and then hands it to Safari." },
      { heading: "Attachments", body: "The preview of an attachment is drawn by iOS. If an attachment is itself a web page, we cannot rule out that iOS loads something from the internet for it." },
      { heading: "What stays on your device", body: "The app remembers your settings, the last 20 files you opened, whether Pro was bought, and a few counts that decide when it may ask for a rating. It keeps copies of files that you drag into it or that another app hands to it. Copies of attachments that you preview or share are deleted when you close the mail. “Clear” empties the list of recent files, but does not delete copies. Deleting the app deletes all of this, but not files that you saved elsewhere. If you back up your device, the backup can contain them." },
      { heading: "If you write to us from the app", body: "The app only prepares an email with its version, the version of iOS and, for feedback, the kind of device and the region setting. “Send This File to Support” also attaches the mail file you have open. You see the email and send it yourself, or not. We use your address, your message and the file only to answer you, and delete them on request." },
    ],
  },
  ko: {
    heading: "앱 MSG/EML Viewer (iPhone·iPad)",
    body: "이 앱은 데이터를 수집하지 않습니다. 계정도, 사용 분석도, 광고도 없습니다. 연 메일 파일은 기기 안에서 읽으며, 앱이 저희나 다른 누구에게 보내지 않습니다.",
    sections: [
      { heading: "인터넷 사용: App Store", body: "앱을 시작할 때와 Pro 안내 화면에서 Pro의 가격과 구매 여부를 Apple에 묻고, 구매하거나 복원할 때 Apple과 통신합니다. 결제는 Apple이 처리합니다. 저희는 판매 합계만 받으며 이름, 주소, 결제 정보는 받지 않습니다." },
      { heading: "인터넷 사용: 메일 속 이미지와 링크", body: "메일에는 인터넷에 있는 이미지의 주소가 들어 있을 수 있습니다. 앱은 그 메일에서 ‘이미지 불러오기’를 누르기 전에는 이런 이미지를 불러오지 않습니다. 누르면 메일에 적힌 서버에서 쿠키 없이 이미지를 가져옵니다. 웹사이트를 열 때처럼 그 서버는 IP 주소와 시각을 알게 되므로, 보낸 사람이 메일을 연 사실을 알 수 있습니다. 이미지는 보관하지 않으며, 메일을 다시 열면 다시 차단됩니다. 링크를 누르면 먼저 확인한 뒤 Safari로 넘깁니다." },
      { heading: "첨부 파일", body: "첨부 파일 미리보기는 iOS가 그립니다. 첨부 파일이 웹 페이지인 경우, iOS가 인터넷에서 무언가를 불러올 가능성을 배제할 수 없습니다." },
      { heading: "기기에 남는 것", body: "앱은 설정, 최근에 연 파일 20개, Pro 구매 여부, 평가를 요청할 시점을 정하는 횟수를 기억합니다. 앱으로 끌어다 놓았거나 다른 앱이 넘겨준 파일은 사본을 보관합니다. 미리 보거나 공유한 첨부 파일의 사본은 메일을 닫을 때 지웁니다. ‘지우기’는 최근 파일 목록만 비우고 사본은 지우지 않습니다. 앱을 삭제하면 모두 지워지지만, 다른 곳에 저장한 파일은 남습니다. 기기를 백업하면 백업에 포함될 수 있습니다." },
      { heading: "앱에서 문의를 보낼 때", body: "앱은 앱 버전과 iOS 버전, 피드백의 경우 기기 종류와 지역 설정이 적힌 이메일을 준비할 뿐입니다. ‘이 파일을 지원팀에 보내기’는 열어 둔 메일 파일도 첨부합니다. 이메일을 직접 확인하고 보낼지 정하시면 됩니다. 이메일 주소, 내용, 파일은 답변에만 쓰고 요청하시면 삭제합니다." },
    ],
  },
  ja: {
    heading: "アプリ「MSG/EML Viewer」（iPhone・iPad）",
    body: "このアプリはデータを収集しません。アカウント、利用状況の分析、広告はありません。開いたメールファイルは端末の中で読み取り、アプリが当方やほかの誰かに送ることはありません。",
    sections: [
      { heading: "通信するとき：App Store", body: "アプリを起動したときとProの案内を開いたときに、Proの価格と購入済みかどうかをAppleに問い合わせます。購入や復元のときにもAppleと通信します。支払いはAppleが処理します。当方が受け取るのは売上の集計だけで、お名前、住所、支払い方法は受け取りません。" },
      { heading: "通信するとき：メールの画像とリンク", body: "メールには、インターネット上の画像の場所が書かれていることがあります。そのメールで「画像を読み込む」をタップするまで、アプリは画像を読み込みません。タップすると、メールに書かれたサーバから、Cookieを使わずに画像を取得します。ウェブサイトを開くときと同じように、そのサーバにはIPアドレスと時刻が伝わるため、メールを開いたことが差出人に知られる可能性があります。画像は保存せず、次にメールを開いたときには再びブロックします。リンクをタップすると、確認のあとSafariで開きます。" },
      { heading: "添付ファイル", body: "添付ファイルのプレビューは、iOSの機能で表示します。添付ファイルがウェブページの場合、iOSがインターネットから何かを読み込む可能性は否定できません。" },
      { heading: "端末に残るもの", body: "アプリは、設定、最近開いた20個のファイル、Proを購入済みかどうか、評価をお願いする時期を決めるための回数を記録します。アプリへドラッグしたファイルと、ほかのアプリから渡されたファイルは、コピーを保存します。プレビューや共有をした添付ファイルのコピーは、メールを閉じるときに削除します。「消去」は最近使った項目の一覧を空にするだけで、コピーは削除しません。アプリを削除すると、これらはすべて消えます。ほかの場所に保存したファイルは残ります。端末をバックアップしている場合は、バックアップに含まれることがあります。" },
      { heading: "アプリからお問い合わせを送るとき", body: "アプリは、アプリとiOSのバージョン、フィードバックの場合は端末の種類と地域の設定を書いたメールを用意するだけです。「このファイルをサポートに送る」では、開いているメールファイルも添付します。メールの内容を見て、送信するかどうかをご自身で決められます。メールアドレス、内容、ファイルは返信のためだけに使い、ご希望があれば削除します。" },
    ],
  },
  de: {
    heading: "Unsere App MSG/EML Viewer (iPhone und iPad)",
    body: "Die App erhebt keine Daten. Es gibt kein Konto, keine Analyse und keine Werbung. Die E-Mail-Dateien, die Sie öffnen, werden auf Ihrem Gerät gelesen; die App schickt sie weder an uns noch an andere.",
    sections: [
      { heading: "Internet: der App Store", body: "Beim Start und auf der Seite zu Pro fragt die App bei Apple ab, was Pro kostet und ob Sie es gekauft haben. Auch beim Kauf und beim Wiederherstellen verbindet sie sich mit Apple. Die Zahlung wickelt Apple ab. Wir erhalten Verkaufssummen, aber weder Name noch Adresse oder Zahlungsdaten." },
      { heading: "Internet: Bilder und Links in einer E-Mail", body: "Eine E-Mail kann auf Bilder im Internet verweisen. Die App lädt sie erst, wenn Sie in dieser E-Mail auf „Bilder laden“ tippen. Dann holt sie die Bilder ohne Cookies von den Servern, die in der E-Mail stehen. Wie bei jeder Website sehen diese Server Ihre IP-Adresse und die Uhrzeit; der Absender kann also erfahren, dass Sie die E-Mail geöffnet haben. Die Bilder werden nicht aufbewahrt, und beim nächsten Öffnen der E-Mail sind sie wieder blockiert. Tippen Sie auf einen Link, fragt die App erst nach und übergibt ihn dann an Safari." },
      { heading: "Anhänge", body: "Die Vorschau eines Anhangs zeichnet iOS. Ist ein Anhang selbst eine Webseite, können wir nicht ausschließen, dass iOS dafür etwas aus dem Internet lädt." },
      { heading: "Was auf Ihrem Gerät bleibt", body: "Die App merkt sich Ihre Einstellungen, die letzten 20 geöffneten Dateien, ob Pro gekauft wurde, und einige Zähler, die bestimmen, wann sie um eine Bewertung bitten darf. Von Dateien, die Sie in die App ziehen oder die eine andere App ihr übergibt, behält sie Kopien. Kopien von Anhängen, die Sie ansehen oder teilen, löscht sie, wenn Sie die E-Mail schließen. „Löschen“ leert die Liste der zuletzt geöffneten Dateien, löscht aber keine Kopien. Wenn Sie die App löschen, verschwindet all das; Dateien, die Sie anderswo gesichert haben, bleiben. Sichern Sie Ihr Gerät in einem Backup, kann es darin enthalten sein." },
      { heading: "Wenn Sie uns aus der App schreiben", body: "Die App bereitet nur eine E-Mail vor, mit ihrer Version, der iOS-Version und beim Feedback auch der Geräteart und der Regionseinstellung. „Diese Datei an den Support senden“ hängt außerdem die geöffnete E-Mail-Datei an. Sie sehen die E-Mail und senden sie selbst oder eben nicht. Ihre Adresse, Ihre Nachricht und die Datei verwenden wir nur, um Ihnen zu antworten, und löschen sie auf Wunsch." },
    ],
  },
  zh: {
    heading: "我们的应用 MSG/EML Viewer（iPhone 和 iPad）",
    body: "该应用不收集任何数据，没有账号，没有使用统计，也没有广告。你打开的邮件文件只在你的设备上读取，应用不会把它们发送给我们或其他任何人。",
    sections: [
      { heading: "使用网络：App Store", body: "启动时和打开 Pro 说明页时，应用会向 Apple 查询 Pro 的价格以及你是否已购买；购买或恢复购买时也会连接 Apple。付款由 Apple 处理。我们只会收到销售汇总，不会收到姓名、地址或付款信息。" },
      { heading: "使用网络：邮件中的图片和链接", body: "邮件可能引用互联网上的图片。在你于该邮件中点按“加载图片”之前，应用不会加载这些图片。点按后，应用会从邮件所写的服务器获取图片，不使用 Cookie。与访问任何网站一样，这些服务器会看到你的 IP 地址和时间，因此发件人可能得知你打开了邮件。图片不会保留，下次打开该邮件时会再次被拦截。点按链接时，应用会先询问，再交给 Safari 打开。" },
      { heading: "附件", body: "附件预览由 iOS 绘制。如果附件本身是网页，我们无法排除 iOS 为其从互联网加载内容的可能。" },
      { heading: "留在设备上的内容", body: "应用会记住你的设置、最近打开的 20 个文件、是否已购买 Pro，以及用来决定何时请求评分的几个计数。你拖入应用的文件和其他应用交给它的文件，应用会保留副本。你预览或共享过的附件，其副本会在你关闭邮件时删除。“清除”只清空最近打开的列表，不会删除副本。删除应用会删除以上全部内容，但不会删除你另存到其他位置的文件。如果你备份设备，备份中可能包含这些内容。" },
      { heading: "从应用中联系我们时", body: "应用只会准备一封电子邮件，其中写有应用版本和 iOS 版本；发送反馈时还包括设备类型和地区设置。“将此文件发送给支持团队”还会附上当前打开的邮件文件。你可以先查看邮件，再决定是否发送。你的邮箱地址、留言和文件只用于回复你，并可应你的要求删除。" },
    ],
  },
};
