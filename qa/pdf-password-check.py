"""Generate deterministic content and inspect downloaded PDFs independently with MuPDF."""
import hashlib
import json
import random
import sys
from pathlib import Path
import pymupdf as pdf

root = Path(sys.argv[1])
source = root / "source.pdf"
if sys.argv[2] == "create":
    doc = pdf.open()
    doc.set_metadata({"title": "ToolQube PDF test", "author": "QA"})
    page = doc.new_page()
    page.insert_text((70, 70), "Text only")
    image = pdf.Pixmap(pdf.csRGB, 1800, 1800, random.Random(42).randbytes(1800**2 * 3), False)
    page = doc.new_page()
    ref = page.insert_image(pdf.Rect(0, 0, 400, 400), pixmap=image)
    page = doc.new_page()
    page.insert_text((70, 70), "Mixed page")
    page.insert_image(pdf.Rect(50, 200, 350, 500), xref=ref)
    page.add_text_annot((420, 120), "Keep this note")
    field = pdf.Widget()
    field.field_name = "Test"
    field.field_type = pdf.PDF_WIDGET_TYPE_TEXT
    field.field_value = "Sample"
    field.rect = pdf.Rect(50, 110, 300, 150)
    page.add_widget(field)
    doc.save(source)
    assert source.stat().st_size > 9_000_000
    sys.exit()

def fingerprint(doc):
    pages = []
    for page in doc:
        pages.append(dict(text=page.get_text(), images=len(page.get_images()),
                          notes=[a.info["content"] for a in page.annots()],
                          fields=[(w.field_name,w.field_value) for w in page.widgets()],
                          pixels=hashlib.sha256(page.get_pixmap().samples).hexdigest()))
    return dict(pages=pages, title=doc.metadata["title"], author=doc.metadata["author"])

expected = fingerprint(pdf.open(source))
doc = pdf.open(root / sys.argv[2])
encrypted = bool(doc.needs_pass)
assert encrypted == (sys.argv[2] == "protected.pdf")
if encrypted:
    assert not doc.authenticate("incorrect")
    assert doc.authenticate(sys.stdin.buffer.read().decode())
    assert doc.metadata["encryption"] == "Standard V5 R6 256-bit AES"
else:
    assert not doc.is_encrypted and not doc.metadata["encryption"]
    assert doc.xref_get_key(-1, "Encrypt")[0] == "null"
assert fingerprint(doc) == expected
print(json.dumps(dict(mupdf=pdf.VersionBind, encryption=doc.metadata["encryption"],
                      wrongRejected=True if encrypted else None, **expected)))
