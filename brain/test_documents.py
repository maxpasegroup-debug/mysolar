"""Offline document fixtures and extraction contract checks. No customer records."""
from io import BytesIO
from unittest import TestCase
from unittest.mock import patch
from xml.sax.saxutils import escape, quoteattr
from zipfile import ZIP_DEFLATED, ZipFile


def pdf_fixture(*pages, password=None):
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    font = DictionaryObject({NameObject(k): NameObject(v) for k, v in
                             [("/Type", "/Font"), ("/Subtype", "/Type1"), ("/BaseFont", "/Helvetica")]})
    for text in pages:
        page = writer.add_blank_page(width=612, height=792)
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
        stream = DecodedStreamObject()
        value = text.encode("ascii").hex()
        stream.set_data(f"BT /F1 12 Tf 36 700 Td <{value}> Tj ET".encode())
        page[NameObject("/Contents")] = stream
    if password is not None:
        writer.encrypt(password)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def office_fixture(kind, extra=None):
    prefix, part = ("word", "document") if kind == "wordprocessingml" else ("xl", "workbook")
    content_type = f"application/vnd.openxmlformats-officedocument.{kind}.{part if prefix == 'word' else 'sheet'}.main+xml"
    types = ('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             f'<Override PartName="/{prefix}/{part}.xml" ContentType="{content_type}"/></Types>')
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        for name, data in {"[Content_Types].xml": types, **(extra or {})}.items():
            archive.writestr(name, data)
    return output.getvalue()


def docx_fixture(*paragraphs, extra=None):
    rows = "".join(f"<w:p><w:r><w:t>{escape(text)}</w:t></w:r></w:p>" for text in paragraphs)
    document = ('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                f'<w:body>{rows}</w:body></w:document>')
    return office_fixture("wordprocessingml", {"word/document.xml": document, **(extra or {})})


def xlsx_fixture(rows, sheet="Ratings", extra=None):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    workbook = (f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets>'
                f'<sheet name={quoteattr(sheet)} sheetId="1" r:id="rId1"/></sheets></workbook>')
    links = ('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             f'<Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
    items = []
    for i, row in enumerate(rows, start=1):
        cells = "".join(f'<c r="{chr(65+j)}{i}" t="inlineStr"><is><t>{escape(str(v))}</t></is></c>'
                        for j, v in enumerate(row))
        items.append(f'<row r="{i}">{cells}</row>')
    worksheet = f'<worksheet xmlns="{ns}"><sheetData>{"".join(items)}</sheetData></worksheet>'
    return office_fixture("spreadsheetml", {
        "xl/workbook.xml": workbook, "xl/_rels/workbook.xml.rels": links,
        "xl/worksheets/sheet1.xml": worksheet, **(extra or {})})


class DocumentTests(TestCase):
    def rejected(self, data, extension, code):
        from .documents import DocumentError, extract
        with self.assertRaises(DocumentError) as failure:
            extract(data, extension)
        self.assertEqual(failure.exception.code, code)
        self.assertEqual(str(failure.exception), code)

    def test_pdf_page_numbers_do_not_collapse_empty_pages(self):
        from .documents import extract
        data = pdf_fixture("Module M7", "", "Rated power 420 W")
        self.assertEqual(extract(data, ".PDF"), [{"location": "Page 1", "text": "Module M7"},
                                                 {"location": "Page 3", "text": "Rated power 420 W"}])
        with patch("brain.documents.MAX_PAGES", 2):
            self.rejected(data, "pdf", "DOCUMENT_TOO_LARGE")
        self.rejected(pdf_fixture(""), "pdf", "NO_EXTRACTABLE_TEXT")
        self.rejected(pdf_fixture("Private", password="fixture"), "pdf", "ENCRYPTED_DOCUMENT")

    def test_utf8_and_utf16_text_with_original_line_numbers(self):
        from .documents import extract
        for encoding in ("utf-8-sig", "utf-16"):
            self.assertEqual(extract("Solar manual\r\n\r\nപാനൽ 450 W".encode(encoding), "txt"),
                             [{"location": "Line 1", "text": "Solar manual"},
                              {"location": "Line 3", "text": "പാനൽ 450 W"}])
        self.rejected(b"\xffPrivate\x00", "txt", "INVALID_DOCUMENT")
        self.rejected(b"\r\n ", "txt", "NO_EXTRACTABLE_TEXT")

    def test_csv_retains_headers_quotes_and_record_numbers(self):
        from .documents import extract
        rows = extract(b'Model,Capacity,Notes\r\n"Sun, 4",420 W,"Tested\nmodule"\r\n', "csv")
        self.assertEqual(rows[-1], {"location": "Row 2",
                                    "text": "Model: Sun, 4 | Capacity: 420 W | Notes: Tested module"})
        self.assertIn("Output: 550 W", extract(b"Model;Output\nPV-5;550 W", "csv")[1]["text"])
        self.rejected(b'Header\n"Broken', "csv", "INVALID_DOCUMENT")

    def test_docx_preserves_tables_and_omits_hidden_and_deleted_runs(self):
        from .documents import extract
        self.assertEqual(extract(docx_fixture("A", "", "B"), "docx")[-1]["location"], "Paragraph 3")
        document = """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body><w:p><w:r><w:t>PV-</w:t></w:r><w:r><w:t>7</w:t></w:r>
        <w:r><w:rPr><w:vanish/></w:rPr><w:t>private text</w:t></w:r>
        <w:del><w:r><w:t>obsolete</w:t></w:r></w:del></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Model</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Power</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>PV-7</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>490 W</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>"""
        fragments = extract(docx_fixture(extra={"word/document.xml": document}), "docx")
        self.assertEqual(fragments[0]["text"], "PV-7")
        self.assertEqual(fragments[-1], {"location": "Table 1 · Row 2", "text": "Model: PV-7 | Power: 490 W"})

    def test_xlsx_retains_sheet_and_row_including_sparse_cells(self):
        from .documents import extract
        rows = extract(xlsx_fixture([["Model", "Power"], ["PV-5", "555 W"]], sheet="Panel A"), "xlsx")
        self.assertEqual(rows[1], {"location": "Panel A · Row 2", "text": "Panel A | Model: PV-5 | Power: 555 W"})
        ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
        strings = f'<sst xmlns="{ns}"><si><r><t>Output</t></r><r><t> (W)</t></r></si></sst>'
        worksheet = f"""<worksheet xmlns="{ns}"><dimension ref="A1:XFD1048576"/>
          <cols><col min="4" max="4" hidden="1"/></cols>
          <sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Panel</t></is></c>
          <c r="C1" t="s"><v>0</v></c></row><row r="2" hidden="1"><c r="A2"><v>135</v></c></row>
          <row r="30000"><c r="A30000"><f>1+2</f><v>3</v></c>
          <c r="C30000"><v>590</v></c><c r="D30000"><v>11</v></c></row></sheetData></worksheet>"""
        data = xlsx_fixture([], extra={"xl/worksheets/sheet1.xml": worksheet, "xl/sharedStrings.xml": strings})
        rows = extract(data, "xlsx")
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[-1], {"location": "Ratings · Row 30000", "text": "Ratings | Output (W): 590"})

    def test_rejects_unsupported_mismatched_and_corrupt_files(self):
        self.rejected(b"test", "exe", "UNSUPPORTED_TYPE")
        self.rejected(b"No PDF", "pdf", "INVALID_DOCUMENT")
        self.rejected(pdf_fixture("Data"), "txt", "INVALID_DOCUMENT")
        self.rejected(docx_fixture("Data"), "xlsx", "INVALID_DOCUMENT")
        self.rejected(b"PK\x03\x04", ".docx", "INVALID_DOCUMENT")
        self.rejected(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "xlsx", "ENCRYPTED_DOCUMENT")

    def test_workbook_efficiency_percentages_and_raw_ratios_stay_distinct(self):
        from .documents import extract
        ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
        styles = f"""<styleSheet xmlns="{ns}"><numFmts><numFmt numFmtId="168" formatCode="0.000%"/></numFmts>
        <cellXfs><xf numFmtId="0"/><xf numFmtId="10"/><xf numFmtId="168"/></cellXfs></styleSheet>"""
        worksheet = f"""<worksheet xmlns="{ns}"><sheetData><row r="1">
        <c s="1"><v>0.204</v></c><c s="2"><v>0.197</v></c><c><v>0.196</v></c>
        </row></sheetData></worksheet>"""
        data = xlsx_fixture([], extra={"xl/worksheets/sheet1.xml": worksheet, "xl/styles.xml": styles})
        self.assertEqual(extract(data, "xlsx")[0]["text"], "Ratings | 20.4% | 19.7% | 0.196")

    def test_rejects_unsafe_office_content_without_opening_any_targets(self):
        for extra in (
            {"word/document.xml": '<!DOCTYPE xml [<!ENTITY t "data">]><xml>&t;</xml>'},
            {"word/vbaProject.bin": b"abc"},
            {"../untrusted": b"x"},
            {"word/_rels/document.xml.rels":
             '<Relationships><Relationship TargetMode="External" Target="https://example.invalid"/></Relationships>'},
        ):
            self.rejected(docx_fixture("Manual", extra=extra), "docx", "UNSAFE_DOCUMENT")
        self.rejected(docx_fixture("Manual", extra={"word/media/repeated": "0"*1_200_000}),
                      "docx", "DOCUMENT_TOO_LARGE")

    def test_size_and_location_limits_never_return_partial_results(self):
        from .documents import MAX_BYTES, MAX_CHARACTERS
        self.rejected(b"x"*(MAX_BYTES+1), "txt", "DOCUMENT_TOO_LARGE")
        self.rejected(b"x"*(MAX_CHARACTERS+1), "txt", "DOCUMENT_TOO_LARGE")
        with patch("brain.documents.MAX_LOCATIONS", 1):
            self.rejected(b"line one\nline two", "txt", "DOCUMENT_TOO_LARGE")
