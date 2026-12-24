"""Read untrusted document bytes as bounded, source-addressable text in the extraction worker."""
import csv
import re
from decimal import Decimal
from io import BytesIO, StringIO
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from defusedxml.ElementTree import fromstring
from defusedxml.common import DefusedXmlException


MAX_BYTES = 8 * 1024 * 1024
MAX_CHARACTERS = 1_000_000
MAX_LOCATIONS = 25_000
MAX_PAGES = 500
MAX_XML = 16 * 1024 * 1024
MAX_EXPANDED = 48 * 1024 * 1024
_OFFICE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_BINARY = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f]")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]")


class DocumentError(ValueError):
    """Stable codes only. Parser errors and snippets must not reach application logs."""

    def __init__(self, code):
        self.code = code
        super().__init__(code)


def _require(condition, code="INVALID_DOCUMENT"):
    if not condition:
        raise DocumentError(code)


def _plain_text(data):
    _require(not data.startswith((b"%PDF-", b"PK\x03\x04", _OFFICE_MAGIC)))
    encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    text = data.decode(encoding)
    _require(not _BINARY.search(text))
    return text


def _text(data):
    for number, line in enumerate(StringIO(_plain_text(data), newline=None), start=1):
        yield f"Line {number}", line


def _table(rows, prefix="", sheet=""):
    """Repeat headings in each source row so independently retrieved values retain their units."""
    headings = None
    for number, cells in rows:
        # Many spreadsheet cells may point at the same shared string.
        _require(sum(len(v) for v in cells.values()) <= MAX_CHARACTERS, "DOCUMENT_TOO_LARGE")
        values = {k: " ".join(v.split()) for k, v in cells.items() if v.strip()}
        if not values:
            continue
        if headings is None:
            # A title can occupy a merged row above the column names.
            if len(values) > 1:
                headings = values if all(len(v) <= 160 and any(c.isalpha() for c in v)
                                         for v in values.values()) else {}
            text = " | ".join(values.values())
        else:
            text = " | ".join(f"{headings[k]}: {v}" if k in headings else v for k, v in values.items())
        yield f"{prefix}Row {number}", f"{sheet} | {text}" if sheet else text


def _csv(data):
    text = _plain_text(data)
    _require(len(text) <= MAX_CHARACTERS * 2, "DOCUMENT_TOO_LARGE")
    try:
        delimiter = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|").delimiter
    except csv.Error:
        delimiter = ","
    def records():
        reader = csv.reader(StringIO(text, newline=""), delimiter=delimiter, strict=True)
        for number, row in enumerate(reader, start=1):
            _require(len(row) <= 16_384, "DOCUMENT_TOO_LARGE")
            yield number, dict(enumerate(row))

    yield from _table(records())


def _pdf(data):
    from pypdf import PdfReader, apply_configuration
    from pypdf.errors import DependencyError, FileNotDecryptedError, LimitReachedError

    _require(data.startswith(b"%PDF-"))
    try:
        with apply_configuration(jbig2dec_binary=None, page_tree_maximum_entries=2048,
                                 zlib_maximum_output_length=MAX_XML, lzw_maximum_output_length=MAX_XML,
                                 stream_decoding_work_maximum_length=MAX_EXPANDED), \
                PdfReader(BytesIO(data), strict=True, xref_stream_maximum_entries=100_000,
                          xref_rebuild_maximum_entries=100_000) as reader:
            _require(not reader.is_encrypted, "ENCRYPTED_DOCUMENT")
            _require(len(reader.pages) <= MAX_PAGES, "DOCUMENT_TOO_LARGE")
            for number, page in enumerate(reader.pages, start=1):
                yield f"Page {number}", page.extract_text()
    except FileNotDecryptedError:
        raise DocumentError("ENCRYPTED_DOCUMENT") from None
    except DependencyError:
        raise DocumentError("UNSAFE_DOCUMENT") from None
    except LimitReachedError:
        raise DocumentError("DOCUMENT_TOO_LARGE") from None


def _xml(archive, name):
    _require(archive.getinfo(name).file_size <= MAX_XML, "DOCUMENT_TOO_LARGE")
    source = archive.read(name)
    _require(source.count(b"<") <= 600_000, "DOCUMENT_TOO_LARGE")
    return fromstring(source, forbid_dtd=True, forbid_entities=True, forbid_external=True)


def _check_archive(archive):
    members = archive.infolist()
    _require(len(members) <= 2048 and sum(f.file_size for f in members) <= MAX_EXPANDED, "DOCUMENT_TOO_LARGE")
    seen = set()
    for entry in members:
        name = entry.filename.casefold()
        _require(not entry.flag_bits & 1, "ENCRYPTED_DOCUMENT")
        _require(entry.compress_type in (ZIP_STORED, ZIP_DEFLATED), "UNSAFE_DOCUMENT")
        _require(entry.file_size <= max(1024 * 1024, entry.compress_size * 300), "DOCUMENT_TOO_LARGE")
        _require(name not in seen and not name.startswith("/") and "\\" not in name and
                 ".." not in name.split("/") and entry.orig_filename == entry.filename, "UNSAFE_DOCUMENT")
        _require(not any(s in name for s in ("vbaproject", "/activex/", "/embeddings/", "/externallinks/")),
                 "UNSAFE_DOCUMENT")
        seen.add(name)
    for member in members:
        if member.filename.lower().endswith(".rels"):
            for link in _xml(archive, member.filename):
                # Static hyperlink labels are useful. Never follow a target or load remote content.
                if link.get("TargetMode", "").lower() == "external":
                    _require(link.get("Type", "").endswith("/hyperlink"), "UNSAFE_DOCUMENT")


def _namespace(element, expected, kind):
    _require(element.tag in {
        f"{{http://schemas.openxmlformats.org/{kind}/2006/main}}{expected}",
        f"{{http://purl.oclc.org/ooxml/{kind}/main}}{expected}"})
    return element.tag[:-len(expected)]


def _word(archive):
    document = _xml(archive, "word/document.xml")
    w = _namespace(document, "document", "wordprocessingml")
    body = document.find(w+"body")
    _require(body is not None)

    def content(node):
        if node.tag in {w+"del", w+"moveFrom", w+"instrText", w+"object"}:
            return
        if node.tag == w+"r" and node.find(w+"rPr/"+w+"vanish") is not None:
            return
        if node.tag == w+"t":
            yield node.text or ""
        elif node.tag in {w+"br", w+"tab", w+"cr"}:
            yield " "
        for child in node:
            yield from content(child)
        if node.tag == w+"p":
            yield "\n"

    def blocks(node):
        for child in node:
            if child.tag in {w+"p", w+"tbl"}:
                yield child
            elif child.tag in {w+"sdt", w+"sdtContent", w+"ins", w+"customXml"}:
                yield from blocks(child)

    paragraph = table = 0
    for block in blocks(body):
        if block.tag == w+"p":
            paragraph += 1
            yield f"Paragraph {paragraph}", "".join(content(block))
        else:
            table += 1
            rows = ((i, {j: "".join(content(c)) for j, c in enumerate(r.findall(w+"tc"))})
                    for i, r in enumerate(block.findall(w+"tr"), start=1))
            yield from _table(rows, f"Table {table} · ")


def _strings(node, ns):
    return "".join(t.text or "" for t in node.iter(ns+"t"))


def _percent_styles(archive, ns):
    """Excel stores percentage cells as fractions. Only recognize unambiguous formats."""
    if "xl/styles.xml" not in archive.namelist():
        return set()
    styles = _xml(archive, "xl/styles.xml")
    formats = {"9", "10"}
    for custom in styles.findall(ns+"numFmts/"+ns+"numFmt"):
        if re.fullmatch(r"[#0]+(?:\.[#0]+)?\s*%", custom.get("formatCode", "")):
            formats.add(custom.attrib["numFmtId"])
    return {str(i) for i, style in enumerate(styles.findall(ns+"cellXfs/"+ns+"xf"))
            if style.get("numFmtId") in formats}


def _sheet_rows(worksheet, ns, strings, percentages):
    """Use explicit cells only. Forged worksheet dimensions must never allocate a dense grid."""
    hidden = [(int(c.get("min")), int(c.get("max"))) for c in worksheet.findall(ns+"cols/"+ns+"col")
              if c.get("hidden") in ("1", "true")]
    _require(len(hidden) <= 256, "DOCUMENT_TOO_LARGE")
    number = 0
    for row in worksheet.iter(ns+"row"):
        current = int(row.get("r", number+1))
        _require(number < current <= 1_048_576)
        number = current
        if row.get("hidden") in ("1", "true"):
            continue
        cells = {}
        column = 0
        for cell in row.findall(ns+"c"):
            ref = cell.get("r")
            if ref:
                match = re.fullmatch(r"([A-Z]{1,3})([1-9]\d{0,6})", ref)
                _require(match and int(match[2]) == number)
                index = 0
                for char in match[1]:
                    index = index*26 + ord(char)-64
                _require(index > column)
                column = index
            else:
                column += 1
            _require(column <= 16_384)
            if cell.find(ns+"f") is not None or any(lo <= column <= hi for lo, hi in hidden):
                continue
            kind = cell.get("t", "n")
            value = cell.findtext(ns+"v", "")
            if kind == "s":
                _require(0 <= int(value) < len(strings))
                value = strings[int(value)]
            elif kind == "inlineStr":
                value = _strings(cell, ns)
            elif kind == "b":
                _require(value in ("0", "1"))
                value = "True" if value == "1" else "False"
            elif kind == "e":
                continue
            elif kind == "n" and value and cell.get("s", "0") in percentages:
                _require(re.fullmatch(r"[+-]?\d{1,20}(?:\.\d{0,20})?(?:[Ee][+-]?\d{1,3})?", value))
                value = format(Decimal(value).scaleb(2), "f")
                value = (value.rstrip("0").rstrip(".") if "." in value else value) + "%"
            cells[column] = value
        yield number, cells


def _workbook(archive):
    workbook = _xml(archive, "xl/workbook.xml")
    ns = _namespace(workbook, "workbook", "spreadsheetml")
    links = _xml(archive, "xl/_rels/workbook.xml.rels")
    targets = {link.get("Id"): link.get("Target") for link in links if link.get("Type", "").endswith("/worksheet")}
    strings = []
    if "xl/sharedStrings.xml" in archive.namelist():
        strings = [_strings(s, ns) for s in _xml(archive, "xl/sharedStrings.xml").findall(ns+"si")]
    percentages = _percent_styles(archive, ns)
    used = set()
    for sheet in workbook.findall(ns+"sheets/"+ns+"sheet"):
        if sheet.get("state", "visible") != "visible":
            continue
        name = sheet.get("name", "").strip()
        _require(name and len(name) <= 64 and not _CONTROL.search(name))
        link_id = next((v for k, v in sheet.items() if k.endswith("}id")), None)
        _require(link_id)
        target = targets.get(link_id)
        _require(target and re.fullmatch(r"(?:/xl/)?worksheets/[\w.-]+\.xml", target), "UNSAFE_DOCUMENT")
        path = target[1:] if target.startswith("/") else "xl/"+target
        _require(path not in used, "UNSAFE_DOCUMENT")
        used.add(path)
        worksheet = _xml(archive, path)
        _require(worksheet.tag == ns+"worksheet")
        yield from _table(_sheet_rows(worksheet, ns, strings, percentages), f"{name} · ", name)


def _office(data, extension):
    _require(not data.startswith(_OFFICE_MAGIC), "ENCRYPTED_DOCUMENT")
    _require(data.startswith(b"PK\x03\x04"))
    with ZipFile(BytesIO(data)) as archive:
        _check_archive(archive)
        types = _xml(archive, "[Content_Types].xml")
        part, suffix = (("/word/document.xml", "wordprocessingml.document") if extension == "docx"
                        else ("/xl/workbook.xml", "spreadsheetml.sheet"))
        kind = f"application/vnd.openxmlformats-officedocument.{suffix}.main+xml"
        _require(not any("macroenabled" in entry.get("ContentType", "").lower() for entry in types), "UNSAFE_DOCUMENT")
        _require(any(entry.get("PartName") == part and entry.get("ContentType") == kind for entry in types))
        yield from (_word(archive) if extension == "docx" else _workbook(archive))


def extract(data: bytes, extension: str) -> list[dict[str, str]]:
    """Extract visible text in document order. Fail the whole import on limit or parsing errors."""
    _require(isinstance(data, bytes) and data)
    _require(len(data) <= MAX_BYTES, "DOCUMENT_TOO_LARGE")
    ext = extension.lower().removeprefix(".") if isinstance(extension, str) else ""
    _require(ext in {"txt", "csv", "pdf", "xlsx", "docx"}, "UNSUPPORTED_TYPE")
    try:
        plain = {"txt": _text, "csv": _csv, "pdf": _pdf}
        sections = plain[ext](data) if ext in plain else _office(data, ext)
        results = []
        count = 0
        for location, text in sections:
            text = _CONTROL.sub("", text).strip()
            if text:
                count += len(text)
                _require(count <= MAX_CHARACTERS and len(results) < MAX_LOCATIONS, "DOCUMENT_TOO_LARGE")
                results.append({"location": location, "text": text})
        _require(results, "NO_EXTRACTABLE_TEXT")
        return results
    except DocumentError:
        raise
    except DefusedXmlException:
        raise DocumentError("UNSAFE_DOCUMENT") from None
    except (MemoryError, OverflowError, RecursionError):
        raise DocumentError("DOCUMENT_TOO_LARGE") from None
    except Exception:
        # Binary formats can throw parser-specific errors that include source content.
        raise DocumentError("INVALID_DOCUMENT") from None
