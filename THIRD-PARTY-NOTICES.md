# Third-party notices

The MIT license in [LICENSE](LICENSE) covers the code and the writing in this
repository. It does not cover the material below.

## Bundled fonts

Three font files are committed under `apps/web/public/fonts/` so the site makes
no external font requests. They are not ours and are not MIT licensed — each is
under the SIL Open Font License 1.1, which permits bundling and redistribution
but has its own conditions, including that the fonts may not be sold on their
own.

| File | Family | Copyright | License |
|---|---|---|---|
| `instrument-serif-latin.woff2` | Instrument Serif | Copyright 2022 The Instrument Serif Project Authors — https://github.com/Instrument/instrument-serif | OFL-1.1 |
| `geist-latin-var.woff2` | Geist | Copyright 2024 The Geist Project Authors — https://github.com/vercel/geist-font | OFL-1.1 |
| `geist-mono-latin-var.woff2` | Geist Mono | Copyright 2024 The Geist Project Authors — https://github.com/vercel/geist-font | OFL-1.1 |

The full OFL 1.1 text ships with each font upstream at the URLs above.

## STDF reader

`packages/engine/src/files/stdf.ts` is our own code, written from the STDF V4
specification. pystdf (Copyright Casey Marshall, GPL-2.0) was used as a program
to make the expected values in `packages/engine/vectors/stdf.json` and is not
part of this repository. The lots under `packages/engine/vectors/stdf/` and in
`apps/web/public/samples/sample-lot.stdf.gz` are made up.

## Standards data and vendor constants

Files under `spec/` record where each implemented constant came from —
manufacturer manuals, NIST publications, published datasheets — with document
numbers and revisions. Those source documents belong to their publishers and are
cited, not redistributed. The numeric values themselves are facts and are
implemented as such; the surrounding explanation is ours and is MIT licensed.

Where a value could not be traced to a primary source, it is recorded in `spec/`
as blocked and is deliberately not implemented.

## TDMS reader

`packages/engine/src/files/tdmsread.ts` is our own code, written from NI's
description of the format. npTDMS (Copyright Adam Reeve, LGPL-3.0) was used as a
program to make the test files under `packages/engine/vectors/tdms/`, the
expected values and `apps/web/public/samples/sample-motor.tdms`, and is not part
of this repository. The measurements in them are made up.

## Access database reader

`packages/engine/src/mdb.ts`, `mdbquery.ts` and `mdbexport.ts` are our own code.
They were written with the help of these open descriptions of the format:

- Jackcess — Copyright Health Market Science and James Ahlborn, Apache License
  2.0 — for the layout of saved queries and calculated columns.
- The HACKING notes of mdbtools for the page and table layout.

Three sample databases under `packages/engine/vectors/mdb/` come from Jackcess
and Jackcess Encrypt and are under the Apache License 2.0 (text and origin in
that folder). They are used by tests only and are not part of the website.
`apps/web/public/samples/sample-shop.accdb` is ours; its people, companies and
orders are made up.

## Measurement file reader (MF4 / MDF)

`packages/engine/src/files/mdf*.ts` and `inflate.ts` are our own code, written
from public descriptions of the ASAM MDF format, RFC 1950 and RFC 1951. asammdf
(Copyright Daniel Hrisca, LGPL-3.0) was used as a program to make the test files
under `packages/engine/vectors/mdf/` and the expected values, and is not part of
this repository. The signals in them and in
`apps/web/public/samples/sample-drive.mf4` are made up.

## Mail reader

`packages/engine/src/mail*.ts` is our own code. It was written after the reader
of our iPhone app MSG/EML Viewer and from the published formats: Microsoft's
Open Specifications [MS-OXTNEF], [MS-CFB], [MS-OXMSG], [MS-OXRTFCP] and
[MS-OXRTFEX], and the RFCs for internet mail and S/MIME.
`apps/web/public/samples/sample-winmail.dat` is ours; its people, companies and
orders are made up.

## Publisher reader

These files under `packages/engine/src/` are a port to TypeScript of parts of
**libmspub** and are **not** MIT licensed. They are under the Mozilla Public
License 2.0 (https://mozilla.org/MPL/2.0/), as each of them says at its top:

- `pubread.ts`, `pubread97.ts`, `pubcollect.ts`, `pubshape.ts`, `pubtables.ts`

The text of the license is in `packages/engine/LICENSE-MPL-2.0.txt`.

libmspub — Copyright Fridrich Strba, Brennan Vincent, David Tardon and the other
contributors — https://git.libreoffice.org/libmspub. The files changed a lot; the
head of each says what is new. Whoever passes them on, changed or not, has to
keep them under the MPL and offer their source. The rest of the website may keep
its own license.

`pubcanvas.ts`, `pubfonts.ts`, `publayout.ts`, `pubmeta.ts`, `pubstream.ts`,
`pubsvg.ts`, `pubtiff.ts`, `pubtypes.ts` and `pub.ts` are our own code (MIT),
written with the help of Microsoft's Open Specifications [MS-ODRAW], [MS-WMF],
[MS-EMF] and [MS-CFB]. Which paragraphs belong to which frame, how text runs
around pictures and how Publisher spaces its lines is not documented; we found it
by comparing files with the PDFs that Publisher had made of them.

Four sample files under `packages/engine/vectors/pub/` come from Apache POI and
are under the Apache License 2.0 (text and origin in that folder). They are used
by tests only and are not part of the website.
`apps/web/public/samples/sample-flyer.pub` is ours; its street, school and fair
are made up.

## CAN databases

`packages/engine/src/files/dbc.ts` is our own code. cantools (Copyright Erik
Moqvist, MIT) was used as a program to check it and to make the expected values
in `packages/engine/vectors/dbc.json`. The vehicle in
`apps/web/public/samples/sample-vehicle.dbc` is made up.

## CAN logs

`packages/engine/src/files/canlog.ts` and `inflate.ts` are our own code.
python-can (Copyright the python-can authors, LGPL-3.0) was used as a program to
write the test logs under `packages/engine/vectors/canlog/`, the expected values
and `apps/web/public/samples/sample-drive.blf`, and is not part of this
repository. The frames in them are made up.

## OpenDocument reader

`packages/engine/src/odf*.ts` is our own code. It was written after the reader
of our own app and from published standards: OASIS OpenDocument 1.2 and 1.3,
RFC 1951 (DEFLATE), FIPS 180-4 and 197 (SHA, AES), NIST SP 800-38D (GCM),
RFC 2898, 7693 and 9106 (PBKDF2, BLAKE2b, Argon2) and Bruce Schneier's
description of Blowfish. No code of LibreOffice or OpenOffice was used.
`apps/web/public/samples/sample-letter.odt` and `sample-budget.ods` are ours;
their people, companies and numbers are made up.

## Measurement system analysis

`packages/engine/src/msa*.ts` and `xlsx.ts` are our own code, written from the
published statistics: two-way analysis of variance with random factors, least
squares, Shewhart control charts, Cohen's and Fleiss' kappa, the Clopper-Pearson
interval, and ECMA-376 for the workbook files. The constants d2 and d3 are
calculated, not copied. No text or table of the AIAG manual is reproduced.
`packages/engine/vectors/msa.json` holds random studies of ours with results from
statsmodels, SciPy and scikit-learn; none of that software is part of the website.
`apps/web/public/samples/gage-rr-*` is ours: the workbook, the report about its
check and the example, whose readings are simulated.

## GS1 application identifiers

`packages/engine/src/gs1table.ts` is made from the GS1 Barcode Syntax
Dictionary, Copyright GS1 AISBL, Apache License 2.0
(github.com/gs1/gs1-syntax-dictionary). Changed: reduced to the columns this
site needs. The code that uses it is ours. GS1 is a registered trademark of
GS1 AISBL; this site is not affiliated with GS1.

## CRC models

The names, parameters and check values of the CRC models in
`packages/engine/src/checksum.ts` and `packages/engine/vectors/crc-reveng.json`
follow the Catalogue of parametrised CRC algorithms by Greg Cook
(reveng.sourceforge.io/crc-catalogue).

## Trademarks

Minitab, Microsoft Access, Excel, Outlook, Exchange, Publisher, Word, WordArt, LibreOffice, OpenOffice, Affinity, TestStand, TDMS, CANape, INCA, Teradyne, Advantest, AUTOSAR, Vector, CANoe, CANalyzer, PEAK, MELSEC, SIMATIC, Allen-Bradley, Modbus, XGT, Keysight, Fluke, Keithley,
Siglent, Vishay and other product names are trademarks of their respective
owners. They appear here only to identify the formats, protocols, modules and
instruments these tools work with. TestBench.tools is independent and is not
affiliated with, endorsed by or sponsored by any of them. The MIT license grants
no rights to any trademark.
