/** The workbook with the same calculations, offered beside the tool. */
const FILES = [
  { href: "/samples/gage-rr-workbook.xlsx", size: "290 KB" },
  { href: "/samples/gage-rr-workbook-example.xlsx", size: "330 KB" },
  { href: "/samples/gage-rr-workbook-check.pdf", size: "110 KB" },
];

export function GageRrWorkbook({ names }: { names: [string, string, string] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {FILES.map((f, i) => (
        <li key={f.href}>
          <a href={f.href} download className="inline-block rounded-btn border border-line-strong bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-mute">
            {names[i]} <span className="font-mono text-xs text-mute">{f.href.split(".").pop()} · {f.size}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
