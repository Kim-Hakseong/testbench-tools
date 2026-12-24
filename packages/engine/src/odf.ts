// OpenDocument files: .odt, .ods, .odp, .odg, their templates and single-file forms. Pure TS, no DOM.
//
// Written after the reader of our own iPhone app and from the OASIS standard
// OpenDocument 1.2 and 1.3. Reads only. A damaged file gives what can be read,
// with notes, or an OdfError; never another exception.

export * from "./odftypes";
export { OdfPackage, type OdfInfo, type OdfKind } from "./odfpackage";
export { columnLetters } from "./odfname";
export { exactText, shownFormula, Workbook, type CellKind, type CellValue, type Drawing, type Look, type Merge, type Sheet, type ShownCell } from "./odfsheet";
export { pictureType, renderDrawing, TextDocument, type OdfPicture, type Rendered, type RenderOptions } from "./odftext";
export { sheetPage, type PrintedSheet } from "./odfprint";
