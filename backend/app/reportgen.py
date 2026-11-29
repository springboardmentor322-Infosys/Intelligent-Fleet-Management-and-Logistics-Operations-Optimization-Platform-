"""Excel and PDF files for reports. The libraries are imported only when needed so the rest of the app runs without them."""
import io
from datetime import datetime
from xml.sax.saxutils import escape

from .routing import IST


def _safe(v):
    """A spreadsheet runs text that starts with = + - @ as a formula, so defuse those."""
    return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v


def to_xlsx(title, headers, rows, summary=None):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError as e:
        raise RuntimeError("Excel export needs the openpyxl package. Install it with: pip install openpyxl") from e
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append([title]); ws["A1"].font = Font(bold=True, size=14)
    ws.append([f"Generated {datetime.now(IST):%d %b %Y %H:%M} IST"])
    for k, v in summary or []:
        ws.append([k, _safe(v)])
    ws.append([])
    ws.append(headers)
    for c in ws[ws.max_row]:
        c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="1F4E9E")
    for r in rows:
        ws.append([_safe(x) for x in r])
    for i, h in enumerate(headers, 1):
        width = max([len(str(h))] + [len(str(r[i - 1])) for r in rows if i - 1 < len(r)])
        ws.column_dimensions[get_column_letter(i)].width = min(45, width + 2)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def to_pdf(title, headers, rows, summary=None):
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    except ImportError as e:
        raise RuntimeError("PDF export needs the reportlab package. Install it with: pip install reportlab") from e
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=24, bottomMargin=24, title=title)
    styles = getSampleStyleSheet()
    small = ParagraphStyle("small", parent=styles["Normal"], fontSize=7.5, leading=9)
    head = ParagraphStyle("head", parent=small, textColor=colors.white, fontName="Helvetica-Bold")
    story = [Paragraph(escape(title), styles["Title"]), Paragraph(f"Generated {datetime.now(IST):%d %b %Y %H:%M} IST", styles["Normal"]), Spacer(1, 8)]
    for k, v in summary or []:
        story.append(Paragraph(f"<b>{escape(str(k))}:</b> {escape(str(v))}", styles["Normal"]))
    story.append(Spacer(1, 8))
    data = [[Paragraph(escape(str(h)), head) for h in headers]] + [[Paragraph(escape(str(x)), small) for x in r] for r in rows]
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F4E9E")), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
                               ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story.append(table)
    doc.build(story)
    return buf.getvalue()


MIME = {"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "pdf": "application/pdf"}


def render(fmt, title, headers, rows, summary):
    return (to_xlsx if fmt == "xlsx" else to_pdf)(title, headers, rows, summary)
