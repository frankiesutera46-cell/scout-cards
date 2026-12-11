"""Free printable templates for juiceboxfootball.cc/templates/.
Run: python3 scripts/make_templates.py  (writes public/templates/*.pdf)"""
import os
from reportlab.lib.pagesizes import letter, landscape
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white, black

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'templates')
os.makedirs(OUT, exist_ok=True)
INK = HexColor('#161614'); GRID = HexColor('#c9c9c9'); SOFT = HexColor('#eeeeee'); PURPLE = HexColor('#8b5cf6')


def footer(c, w):
    c.setFont('Helvetica', 7); c.setFillColor(HexColor('#888888'))
    c.drawRightString(w - 24, 14, 'Free template from juiceboxfootball.cc  -  build these digitally in Juice Box Football')
    c.setFillColor(black)


def field(c, x, y, w, h, ol=True, yards=15):
    """Blank field box: yard lines every 5, hash ticks, line of scrimmage, optional OL ovals."""
    c.setStrokeColor(INK); c.setLineWidth(1.2); c.rect(x, y, w, h)
    los = y + h * 0.30
    step = (h - (los - y)) / (yards / 5 + 0.4)
    c.setLineWidth(0.5); c.setStrokeColor(GRID)
    k = 1
    while los + k * step < y + h - 2:
        c.line(x, los + k * step, x + w, los + k * step); k += 1
    c.line(x, los - step, x + w, los - step)
    for frac in (1 / 3, 2 / 3):  # hash ticks
        hx = x + w * frac
        yy = y + 4
        while yy < y + h - 4:
            c.line(hx - 4, yy, hx + 4, yy); yy += step / 5
    c.setStrokeColor(INK); c.setLineWidth(1); c.setDash(4, 3); c.line(x, los, x + w, los); c.setDash()
    if ol:
        r = min(w, h) * 0.022; gap = r * 2.7; cx = x + w / 2
        for i in range(-2, 3):
            px = cx + i * gap
            if i == 0:
                c.rect(px - r, los - r * 2.2, 2 * r, 2 * r)
            else:
                c.ellipse(px - r, los - r * 2.2, px + r, los - r * 0.2)


def header_fields(c, x, y, w, labels):
    cw = w / len(labels)
    c.setLineWidth(0.6); c.setStrokeColor(INK)
    for i, l in enumerate(labels):
        c.setFont('Helvetica-Bold', 7); c.drawString(x + i * cw + 4, y + 13, l.upper())
        c.line(x + i * cw + 4, y + 2, x + (i + 1) * cw - 8, y + 2)


def scout_card():
    W, H = landscape(letter); c = canvas.Canvas(os.path.join(OUT, 'scout-card-blank.pdf'), pagesize=(W, H))
    c.setTitle('Blank Football Scout Card'); c.setAuthor('Juice Box Football')
    for _ in range(2):
        m = 30
        c.setFillColor(INK); c.rect(m, H - m - 34, W - 2 * m, 34, fill=1, stroke=0)
        c.setFillColor(white); c.setFont('Helvetica-Bold', 16); c.drawString(m + 12, H - m - 23, 'SCOUT CARD')
        c.setFont('Helvetica', 9); c.drawRightString(W - m - 12, H - m - 21, 'CARD #  ______')
        c.setFillColor(black)
        header_fields(c, m, H - m - 70, W - 2 * m, ['Formation', 'Play / Concept', 'Down & Dist', 'Hash', 'Personnel'])
        field(c, m, 92, W - 2 * m, H - m - 82 - 92)
        c.setFont('Helvetica-Bold', 7); c.drawString(m, 78, 'NOTES / COACHING POINTS')
        c.setLineWidth(0.5)
        for yy in (60, 40): c.line(m, yy, W - m, yy)
        footer(c, W); c.showPage()
    c.save()


def scout_card_4up():
    W, H = landscape(letter); c = canvas.Canvas(os.path.join(OUT, 'scout-cards-4-per-page.pdf'), pagesize=(W, H))
    c.setTitle('Football Scout Cards, 4 per Page'); c.setAuthor('Juice Box Football')
    m, g = 26, 14; bw = (W - 2 * m - g) / 2; bh = (H - 2 * m - g - 10) / 2
    for col in range(2):
        for row in range(2):
            x = m + col * (bw + g); y = m + 10 + row * (bh + g)
            c.setFillColor(SOFT); c.rect(x, y + bh - 22, bw, 22, fill=1, stroke=0); c.setFillColor(black)
            c.setFont('Helvetica-Bold', 8); c.drawString(x + 6, y + bh - 14, '#____   FORMATION ______________   PLAY ______________   D&D ______')
            field(c, x, y + 20, bw, bh - 42)
            c.setFont('Helvetica', 7); c.drawString(x + 2, y + 6, 'Notes: ____________________________________________________________')
    footer(c, W); c.showPage(); c.save()


def play_sheet():
    W, H = letter; c = canvas.Canvas(os.path.join(OUT, 'play-sheet-rules-by-position.pdf'), pagesize=(W, H))
    c.setTitle('Football Play Sheet with Rules by Position'); c.setAuthor('Juice Box Football')
    for preset in (['PST', 'PSG', 'C', 'BSG', 'BST', 'TE', 'WR', 'RB', 'QB'], ['LINE', 'X', 'Z', 'Y', 'H', 'RB', 'QB']):
        m = 28
        c.setFillColor(INK); c.rect(m, H - m - 34, W - 2 * m, 34, fill=1, stroke=0)
        c.setFillColor(white); c.setFont('Helvetica-Bold', 16); c.drawString(m + 12, H - m - 23, 'PLAY: ________________________')
        c.setFillColor(black)
        top = H - m - 44; bw = (W - 2 * m - 10) / 2; bh = 210
        for i in range(2):
            x = m + i * (bw + 10)
            field(c, x, top - bh, bw, bh)
            c.setFillColor(SOFT); c.rect(x, top - bh - 18, bw, 18, fill=1, stroke=1); c.setFillColor(black)
            c.setFont('Helvetica', 8); c.drawString(x + 6, top - bh - 12, 'vs __________________')
        ty = top - bh - 34; rh = min(44, (ty - 40) / (len(preset) + 1))
        cols = [(m, 54, 'POS'), (m + 54, 300, 'RULES AND ASSIGNMENT'), (m + 354, W - 2 * m - 354, 'NOTES')]
        c.setFillColor(INK); c.rect(m, ty - rh, W - 2 * m, rh, fill=1, stroke=0); c.setFillColor(white)
        c.setFont('Helvetica-Bold', 8)
        for cx, cw, t in cols: c.drawCentredString(cx + cw / 2, ty - rh + rh / 2 - 3, t)
        c.setFillColor(black); c.setStrokeColor(GRID)
        for r, pos in enumerate(preset):
            yy = ty - rh * (r + 2)
            if r % 2 == 0: c.setFillColor(SOFT); c.rect(m, yy, W - 2 * m, rh, fill=1, stroke=0); c.setFillColor(black)
            c.setFont('Helvetica-Bold', 9); c.drawCentredString(m + 27, yy + rh / 2 - 3, pos)
            for cx, cw, t in cols: c.rect(cx, yy, cw, rh, fill=0, stroke=1)
        footer(c, W); c.showPage()
    c.save()


def call_sheet():
    W, H = landscape(letter); c = canvas.Canvas(os.path.join(OUT, 'defensive-call-sheet.pdf'), pagesize=(W, H))
    c.setTitle('Defensive Call Sheet by Down and Distance'); c.setAuthor('Juice Box Football')
    m = 26
    c.setFillColor(INK); c.rect(m, H - m - 30, W - 2 * m, 30, fill=1, stroke=0)
    c.setFillColor(white); c.setFont('Helvetica-Bold', 14); c.drawString(m + 10, H - m - 20, 'DEFENSIVE CALL SHEET')
    c.setFont('Helvetica', 9); c.drawRightString(W - m - 10, H - m - 19, 'VS ____________________    DATE ________')
    c.setFillColor(black)
    boxes = ['1st & 10', '2nd & Long (7+)', '2nd & Medium (4-6)', '2nd & Short (1-3)', '3rd & Long (7+)',
             '3rd & Medium (4-6)', '3rd & Short (1-3)', '4th Down', 'Red Zone', 'Goal Line', '2-Minute', 'Pressures / Sims']
    cols, rows = 4, 3; g = 8
    bw = (W - 2 * m - g * (cols - 1)) / cols; bh = (H - 2 * m - 40 - g * (rows - 1) - 8) / rows
    for i, t in enumerate(boxes):
        col, row = i % cols, i // cols
        x = m + col * (bw + g); y = H - m - 40 - (row + 1) * bh - row * g
        c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x, y, bw, bh)
        hot = t.startswith('3rd')  # dark header with a purple stripe and underline: purple is the accent
        c.setFillColor(INK); c.rect(x, y + bh - 18, bw, 18, fill=1, stroke=0)
        if hot: c.setFillColor(PURPLE); c.rect(x, y + bh - 18, 5, 18, fill=1, stroke=0); c.rect(x, y + bh - 20, bw, 2, fill=1, stroke=0)
        c.setFillColor(white); c.setFont('Helvetica-Bold', 9); c.drawString(x + (11 if hot else 6), y + bh - 12.5, t.upper())
        c.setFillColor(black); c.setStrokeColor(GRID); c.setLineWidth(0.5)
        yy = y + bh - 34
        while yy > y + 6:
            c.line(x + 6, yy, x + bw - 6, yy); yy -= 16
    footer(c, W); c.showPage(); c.save()


if __name__ == '__main__':
    scout_card(); scout_card_4up(); play_sheet(); call_sheet()
    print(sorted(os.listdir(OUT)))
