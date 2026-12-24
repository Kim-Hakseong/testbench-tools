import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { AnswerBox, DataWell, Faq, ParamsTable, Section, type FaqItem } from "@/components/tool/AeoBlocks";
import { AppCard } from "@/components/tool/AppCard";
import { CodeSnippet } from "@/components/tool/CodeSnippet";
import { MdbViewerTool } from "@/components/tool/MdbViewerTool";
import { RelatedTools, ToolShell } from "@/components/tool/ToolShell";
import { JsonLd, toolJsonLd } from "@/lib/jsonld";

const TITLE = "MDB Viewer — open .mdb and .accdb files without Access";

export const metadata: Metadata = {
  alternates: { canonical: "/tools/mdb-viewer/" },
  title: TITLE,
  description:
    "Free online MDB and ACCDB viewer: open a Microsoft Access database without Access, sort and filter its tables, read queries as SQL, export a table to CSV. No upload.",
  openGraph: { url: "/tools/mdb-viewer/",
    images: ["/og/mdb-viewer.png"], siteName: "TestBench.tools", title: TITLE, description: "Open a Microsoft Access database in your browser: tables, queries as SQL, CSV export. No upload.", type: "website" },
};

const FAQS: FaqItem[] = [
  {
    q: "How do I open an .mdb or .accdb file without Microsoft Access?",
    a: "Choose the file at the top of this page. Its tables appear in a list; pick one to read it. You need no Access, no database driver and no account. To keep the data, export a table as CSV.",
  },
  {
    q: "Is my database uploaded?",
    a: "No. The browser reads the file on your own device and the page works on it there. The site has no upload endpoint.",
  },
  {
    q: "Which versions of Access does it read?",
    a: "Files in the formats of Access 97 to Access 2019, .mdb and .accdb. It was tested on the 103 sample databases of the open-source Jackcess project and on 218 real ones from public sources: 315 open, and the other six are encrypted .accdb files, which it refuses. In the real ones, every cell was compared with a second reader. Files from Access 2.0 and older were not tested.",
  },
  {
    q: "How large can the database be?",
    a: "There is no fixed limit. The file is read in pieces and the work runs in the background, so the page stays usable. In our tests in desktop Chrome, files up to 1.5 GB opened in about five seconds, and the page used up to 1 GB of memory. Sorting a table of about two million rows took 6 to 13 seconds. A search in every column of such a table can take half a minute; a search in one column is about three times faster. On a PC with little memory, stay under about 500 MB. Large files were not tested on a phone.",
  },
  {
    q: "Can it open a database with a password?",
    a: "An .accdb file with a password is encrypted and cannot be opened here: remove the password in Access first. An older .mdb file that only has a database password is not encrypted, so its tables can be read.",
  },
  {
    q: "Why is a table listed under “Linked tables” without rows?",
    a: "Many Access applications are split in two: one file holds the forms and queries, another holds the data. The first file only stores a link. The viewer shows where the link points; open that file to see the rows.",
  },
  {
    q: "Can it show forms, reports or VBA code?",
    a: "No. It shows tables and saved queries. Queries are shown as SQL text, they are not run. Forms, reports, macros and modules are not shown.",
  },
  {
    q: "Are the numbers exact after an export?",
    a: "Currency, Decimal and Large Number values keep every digit in the CSV. The program that opens the CSV may change them: Excel keeps only 15 significant digits, 32,767 characters in a cell and 1,048,576 rows on a sheet.",
  },
  {
    q: "What happens to attachments and OLE objects?",
    a: "An attachment column shows the names of the attached files, a multi-value column shows its values. OLE objects, such as pictures, are shown as a size in bytes. In the CSV they are written as hexadecimal text up to 64 KB, and above that as their size only. The files inside cannot be saved from this page.",
  },
];

const SH_SNIPPET = `# The same from a terminal on Linux, with the open-source mdbtools
#   sudo apt install mdbtools
mdb-tables -1 results.mdb                      # list the tables
mdb-export results.mdb UUT_RESULT > uut.csv    # one table as CSV
mdb-queries -L results.mdb                     # list the saved queries`;

export default function Page() {
  return (
    <>
      <JsonLd data={toolJsonLd({ name: "MDB / ACCDB Viewer", description: metadata.description!, slug: "mdb-viewer", faqs: FAQS })} />
      <ToolShell slug="mdb-viewer">
        <MdbViewerTool />
        {/* Rowhatch. Shows nothing until content/store-links.json has its link. */}
        <AppCard slug="mdb-viewer" />
        <AdSlot id="mdb-viewer-results" />

        <AnswerBox>
          This page opens a Microsoft Access database (.mdb or .accdb) in the
          browser, without Access and without uploading it. Pick a table to
          browse it, click a column heading to sort, filter by any column, and
          read the saved queries as SQL. The table on screen exports to CSV. The file itself is
          only read, never changed.
        </AnswerBox>

        <Section title="How to use it">
          <p>
            Drop the file on the panel, or open the sample database first to see
            how it works. The number beside each table is its row count. A
            click on a column heading sorts up, a second click sorts down, a
            third returns to the order in the file. The filter looks in every
            column until you choose one; pictures and other binary data are not
            searched.
          </p>
          <p>
            Long text is shortened in the table. Click a row number to read that
            row in full, one field per line. The CSV button exports what you
            see: with a filter on, only the rows that match, in the order you
            sorted them.
          </p>
        </Section>

        <Section title="Test results from NI TestStand">
          <p>
            TestStand can log its results to an Access database. If a station
            left you an .mdb or .accdb file and the PC in front of you has no
            Access, this page is enough to look inside. With TestStand&apos;s
            default schema, start with these tables:
          </p>
          <DataWell>
            UUT_RESULT{"   "}one row per unit tested: serial number, station, result
            <br />
            STEP_RESULT{"  "}one row per step, linked by UUT_RESULT
            <br />
            PROP_RESULT{"  "}the values a step recorded, linked by STEP_RESULT
          </DataWell>
          <p>
            To follow one unit, find its row in UUT_RESULT, copy its ID, then
            filter STEP_RESULT where the column UUT_RESULT equals that ID. A
            station that uses its own schema will have other table names.
          </p>
        </Section>

        <Section title="What is inside an Access file">
          <p>
            An Access database is one file made of fixed-size pages: 2 KB in
            Access 97, 4 KB since Access 2000. One page type holds rows, another
            describes a table, and a hidden table called MSysObjects lists
            everything in the file. This page starts at that list and leaves the
            system tables out of what it shows.
          </p>
          <p>
            Saved queries are not stored as SQL. Access breaks them into parts
            and keeps those in another hidden table. The SQL you see here is put
            together again from the parts, so spacing and brackets can differ
            from what was typed.
          </p>
          <p>
            Dates in Access have no time zone, and none is added. A date without
            a time is shown as a date only, and a time without a date as a time
            only.
          </p>
        </Section>

        <AdSlot id="mdb-viewer-content" />

        <Section title="Parameters">
          <ParamsTable
            rows={[
              { name: "Input", value: ".mdb · .accdb", note: "formats of Access 97 to 2019" },
              { name: "Shown", value: "tables · queries as SQL · link targets", note: "no forms, reports, macros or VBA" },
              { name: "CSV", value: "one table, UTF-8", note: "with the current filter and sort; Yes/No as 1/0" },
              { name: "Refused", value: "encrypted .accdb", note: "remove the password in Access first" },
              { name: "Damaged files", value: "readable rows are kept", note: "a file cut short is named as such; lost values are counted, not guessed" },
            ]}
          />
        </Section>

        <Section title="On the command line">
          <CodeSnippet language="Shell" code={SH_SNIPPET} />
        </Section>

        <Faq items={FAQS} />
        <RelatedTools slugs={["tdms-viewer", "csv-waveform-plotter", "hex-file-viewer"]} />
      </ToolShell>
    </>
  );
}
