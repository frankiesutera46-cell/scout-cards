"""Free coach resource library for juiceboxfootball.cc/resources/.
Run: python3 scripts/make_resources.py  (writes public/resources/*.pdf and *.png previews)"""
import os, shutil, subprocess
from reportlab.lib.pagesizes import letter, landscape
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white, black
from make_templates import field, footer, header_fields, INK, GRID, SOFT, PURPLE, OUT as TPL

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'resources')
os.makedirs(OUT, exist_ok=True)


def doc(name, title, size):
    c = canvas.Canvas(os.path.join(OUT, name + '.pdf'), pagesize=size)
    c.setTitle(title); c.setAuthor('Juice Box Football')
    return c


def bar(c, W, H, m, left, right='', h=30):
    c.setFillColor(INK); c.rect(m, H - m - h, W - 2 * m, h, fill=1, stroke=0)
    c.setFillColor(white); c.setFont('Helvetica-Bold', 14); c.drawString(m + 10, H - m - h + 10, left)
    c.setFont('Helvetica', 9); c.drawRightString(W - m - 10, H - m - h + 11, right)
    c.setFillColor(black)


def box(c, x, y, w, h, title, hot=False, lines=16):
    c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x, y, w, h)
    c.setFillColor(INK); c.rect(x, y + h - 18, w, 18, fill=1, stroke=0)
    if hot: c.setFillColor(PURPLE); c.rect(x, y + h - 18, 5, 18, fill=1, stroke=0); c.rect(x, y + h - 20, w, 2, fill=1, stroke=0)
    c.setFillColor(white); c.setFont('Helvetica-Bold', 9); c.drawString(x + (11 if hot else 6), y + h - 12.5, title.upper())
    c.setFillColor(black); c.setStrokeColor(GRID); c.setLineWidth(0.5)
    yy = y + h - 34
    while yy > y + 6:
        c.line(x + 6, yy, x + w - 6, yy); yy -= lines


def grid_boxes(c, W, H, m, top, titles, cols, rows, hot=()):
    g = 8
    bw = (W - 2 * m - g * (cols - 1)) / cols; bh = (top - m - 8 - g * (rows - 1)) / rows
    for i, t in enumerate(titles):
        col, row = i % cols, i // cols
        box(c, m + col * (bw + g), top - (row + 1) * bh - row * g, bw, bh, t, hot=t in hot)


def table(c, x, top, w, cols, nrows, rh, numbered=False):
    """cols: [(label, fraction)]. Dark header row, zebra body."""
    c.setFillColor(INK); c.rect(x, top - rh, w, rh, fill=1, stroke=0)
    c.setFillColor(white); c.setFont('Helvetica-Bold', 8)
    xs = [x]
    for label, f in cols: xs.append(xs[-1] + w * f)
    for i, (label, f) in enumerate(cols): c.drawCentredString((xs[i] + xs[i + 1]) / 2, top - rh + rh / 2 - 3, label.upper())
    c.setFillColor(black)
    for r in range(nrows):
        yy = top - rh * (r + 2)
        if r % 2 == 0: c.setFillColor(SOFT); c.rect(x, yy, w, rh, fill=1, stroke=0); c.setFillColor(black)
        c.setStrokeColor(GRID); c.setLineWidth(0.5)
        for i in range(len(cols)): c.rect(xs[i], yy, xs[i + 1] - xs[i], rh, fill=0, stroke=1)
        if numbered: c.setFont('Helvetica-Bold', 8); c.drawCentredString((xs[0] + xs[1]) / 2, yy + rh / 2 - 3, str(r + 1))
    c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x, top - rh * (nrows + 1), w, rh * (nrows + 1))


def offensive_call_sheet():
    W, H = landscape(letter); c = doc('offensive-call-sheet', 'Offensive Call Sheet by Situation', (W, H)); m = 26
    bar(c, W, H, m, 'OFFENSIVE CALL SHEET', 'VS ____________________    DATE ________')
    t = ['Openers', '1st & 10', '2nd & Long (7+)', '2nd & Medium / Short', '3rd & Long (7+)', '3rd & Medium (4-6)',
         '3rd & Short (1-3)', 'Red Zone', 'Goal Line / 2-Point', '2-Minute', 'Backed Up', 'Shots / Specials']
    grid_boxes(c, W, H, m, H - m - 40, t, 4, 3, hot=[x for x in t if x.startswith('3rd')])
    footer(c, W); c.showPage(); c.save()


def defensive_game_plan():
    W, H = landscape(letter); c = doc('defensive-game-plan', 'Defensive Game Plan Call Sheet, 2 Pages', (W, H)); m = 26
    bar(c, W, H, m, 'DEFENSIVE GAME PLAN  -  BY FORMATION', 'VS ____________________    DATE ________')
    grid_boxes(c, W, H, m, H - m - 40, ['2x2', '3x1', 'Empty', '2-Back', 'Bunch / Stack', 'Heavy / Unbalanced'], 3, 2)
    footer(c, W); c.showPage()
    bar(c, W, H, m, 'DEFENSIVE GAME PLAN  -  SITUATIONS', 'PAGE 2')
    t = ['1st & 10', '2nd & Long', '2nd & Short', '3rd & Long', '3rd & Medium', '3rd & Short', 'Red Zone', 'Goal Line',
         'Keys and Checks', 'Motion / Shift Alerts', 'Sudden Change', 'Halftime Adjustments']
    grid_boxes(c, W, H, m, H - m - 40, t, 4, 3, hot=[x for x in t if x.startswith('3rd')])
    footer(c, W); c.showPage(); c.save()


def personnel_call_sheet():
    """Two landscape pages. Page 1: personnel groups down the side, down and distance across the top,
    a run/pass line in every cell. Page 2: a red zone grid by field band with notes, then short
    yardage, goal line and 2-minute."""
    W, H = landscape(letter); c = doc('personnel-call-sheet', 'Call Sheet by Personnel and Down and Distance, 2 Pages', (W, H)); m = 26
    cols = ['1st & 10', '2nd & 1-6', '2nd & 7+', '3rd & 1-3', '3rd & 4-6', '3rd & 7+']
    IW = W - 2 * m; x0 = m; hh = 14

    def head(x, y, w, t, hot=False, left=False, h=hh):
        c.setFillColor(INK); c.rect(x, y - h, w, h, fill=1, stroke=0)
        if hot: c.setFillColor(PURPLE); c.rect(x, y - h, 4, h, fill=1, stroke=0); c.rect(x, y - h - 1.5, w, 1.5, fill=1, stroke=0)
        c.setFillColor(white); c.setFont('Helvetica-Bold', 8)
        if left: c.drawString(x + 10, y - h + (h - 6) / 2, t.upper())
        else: c.drawCentredString(x + w / 2, y - h + (h - 6) / 2, t.upper())
        c.setFillColor(black)

    def rp(x, y, w):
        c.setFillColor(SOFT); c.rect(x, y - 13, w, 13, fill=1, stroke=0)
        c.setFillColor(HexColor('#55554f')); c.setFont('Helvetica', 7.5); c.drawCentredString(x + w / 2, y - 9.5, 'R ____%   P ____%'); c.setFillColor(black)

    def rules(x, y0, y1, w, step=14):
        c.setStrokeColor(GRID); c.setLineWidth(0.5); yy = y0 - step
        while yy > y1 + 3: c.line(x + 5, yy, x + w - 5, yy); yy -= step

    # Page 1
    bar(c, W, H, m, 'CALL SHEET BY PERSONNEL', 'VS ____________________    DATE ________')
    pw = 70; cw = (IW - pw) / len(cols); top = H - m - 38; bot = m + 12; gap = 5; rh = (top - bot - gap * 3) / 4; y = top
    for r in range(4):
        head(x0, y, pw, 'Personnel')
        for i, t in enumerate(cols): head(x0 + pw + i * cw, y, cw, t, hot=t.startswith('3rd'))
        by = y - rh
        for i in range(len(cols)):
            cx = x0 + pw + i * cw; rp(cx, y - hh - 1.5, cw); rules(cx, y - hh - 15, by, cw)
        c.setStrokeColor(GRID); c.setLineWidth(0.5); c.line(x0 + 10, by + rh / 2 - 6, x0 + pw - 10, by + rh / 2 - 6)
        c.setFillColor(HexColor('#8a8a85')); c.setFont('Helvetica', 6); c.drawCentredString(x0 + pw / 2, by + rh / 2 - 15, 'GROUP'); c.setFillColor(black)
        c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x0, by, IW, rh)
        for i in range(len(cols)): c.line(x0 + pw + i * cw, by, x0 + pw + i * cw, y)
        y = by - gap
    footer(c, W); c.showPage()

    # Page 2: red zone by field band and situation, notes on the right, then three situation boxes
    bar(c, W, H, m, 'CALL SHEET BY PERSONNEL  -  RED ZONE AND SITUATIONS', 'PAGE 2')
    y = top; stripH = 130; rzB = bot + stripH + gap
    head(x0, y, IW, 'Red Zone', hot=True, left=True, h=16); y -= 18
    bands = ['25-20', '20-15', '15-10', '10-Goal']; gw = IW * 0.72; bw = gw / 4; nx = x0 + gw; nw = IW - gw
    for i, t in enumerate(bands):
        c.setFont('Helvetica-Bold', 9); c.drawCentredString(x0 + i * bw + bw / 2, y - 11, t); rp(x0 + i * bw, y - 15, bw)
    c.setFont('Helvetica-Bold', 9); c.drawCentredString(nx + nw / 2, y - 11, 'NOTES')
    gy = y - 28; groups = ['1st & 10  /  2nd & 1-6', '2nd & 7+  /  3rd & 4-6', '3rd & 7+']; gh = (gy - rzB) / len(groups)
    c.setStrokeColor(INK); c.setLineWidth(1)
    for i in range(1, 4): c.line(x0 + i * bw, rzB, x0 + i * bw, y)
    for t in groups:
        c.setFillColor(HexColor('#d9d9d4')); c.rect(x0, gy - 12, gw, 12, fill=1, stroke=0)
        c.setFillColor(black); c.setFont('Helvetica-Bold', 8); c.drawCentredString(x0 + gw / 2, gy - 9, t.upper())
        for i in range(4): rules(x0 + i * bw, gy - 12, gy - gh, bw)
        gy -= gh
    rules(nx, y - 15, rzB, nw)
    c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x0, rzB, IW, top - rzB); c.line(nx, rzB, nx, y)
    y = rzB - gap; bh = y - bot; tw = IW / 3
    for i, t in enumerate(['Short Yardage', 'Goal Line', '2-Minute']):
        head(x0 + i * tw, y, tw, t); rules(x0 + i * tw, y - hh, y - bh, tw)
    c.setStrokeColor(INK); c.setLineWidth(1); c.rect(x0, y - bh, IW, bh)
    for i in (1, 2): c.line(x0 + i * tw, y - bh, x0 + i * tw, y)
    footer(c, W); c.showPage(); c.save()


def install_sheet():
    W, H = letter; c = doc('install-sheet', 'Football Install Sheet, 6 Plays per Page', (W, H)); m = 28
    bar(c, W, H, m, 'INSTALL SHEET', 'DAY ______    UNIT ____________')
    g = 10; top = H - m - 40; bw = (W - 2 * m - g) / 2; bh = (top - m - 10 - 2 * g) / 3
    for i in range(6):
        x = m + (i % 2) * (bw + g); y = top - (i // 2 + 1) * bh - (i // 2) * g
        c.setFillColor(SOFT); c.rect(x, y + bh - 18, bw, 18, fill=1, stroke=0); c.setFillColor(black)
        c.setFont('Helvetica-Bold', 8); c.drawString(x + 6, y + bh - 12, 'PLAY ______________________   VS ____________')
        field(c, x, y + 44, bw, bh - 62)
        c.setFont('Helvetica-Bold', 7); c.drawString(x + 2, y + 34, 'COACHING POINTS')
        c.setStrokeColor(GRID); c.setLineWidth(0.5)
        for yy in (22, 8): c.line(x, y + yy, x + bw, y + yy)
    footer(c, W); c.showPage(); c.save()


def wristband():
    W, H = landscape(letter); c = doc('wristband-cards', 'Wristband Play Cards, 4 per Page', (W, H)); m = 30
    bar(c, W, H, m, 'WRISTBAND CARDS', 'CUT ON THE OUTLINE  -  30 CALLS PER CARD')
    cw, ch = 4.75 * 72, 2.4 * 72
    spots = [(m, H - m - 46 - ch), (W - m - cw, H - m - 46 - ch), (m, H - m - 46 - 2 * ch - 22), (W - m - cw, H - m - 46 - 2 * ch - 22)]
    for x, y in spots:
        c.setStrokeColor(INK); c.setLineWidth(1.2); c.rect(x, y, cw, ch)
        colw = cw / 3; rh = ch / 10
        for col in range(3):
            for r in range(10):
                yy = y + ch - (r + 1) * rh; n = col * 10 + r + 1
                if r % 2 == 0: c.setFillColor(SOFT); c.rect(x + col * colw, yy, colw, rh, fill=1, stroke=0)
                c.setFillColor(INK); c.rect(x + col * colw, yy, 20, rh, fill=1, stroke=0)
                c.setFillColor(white); c.setFont('Helvetica-Bold', 8); c.drawCentredString(x + col * colw + 10, yy + rh / 2 - 3, str(n))
                c.setFillColor(black); c.setStrokeColor(GRID); c.setLineWidth(0.4); c.rect(x + col * colw, yy, colw, rh, fill=0, stroke=1)
        c.setStrokeColor(INK); c.setLineWidth(1.2); c.rect(x, y, cw, ch)
    footer(c, W); c.showPage(); c.save()


def practice_script():
    W, H = letter; c = doc('practice-script', 'Football Practice Script', (W, H)); m = 28
    bar(c, W, H, m, 'PRACTICE SCRIPT', 'DATE ________    PERIOD ____________')
    cols = [('#', .05), ('Hash', .07), ('D & D', .09), ('Pers', .08), ('Formation', .2), ('Play', .26), ('Defense / Look', .25)]
    table(c, m, H - m - 40, W - 2 * m, cols, 30, 21, numbered=True)
    footer(c, W); c.showPage(); c.save()


def tendency_chart():
    W, H = landscape(letter); c = doc('formation-tendency-chart', 'Opponent Formation Tendency Chart', (W, H)); m = 26
    bar(c, W, H, m, 'FORMATION TENDENCY CHART', 'OPPONENT ____________________    GAMES ________')
    cols = [('Formation', .2), ('Count', .07), ('Run', .07), ('Pass', .07), ('Strong', .08), ('Weak', .08), ('Top plays', .23), ('Notes', .2)]
    table(c, m, H - m - 40, W - 2 * m, cols, 18, 25)
    footer(c, W); c.showPage(); c.save()


def depth_chart():
    W, H = landscape(letter); c = doc('depth-chart', 'Football Depth Chart, Offense and Defense', (W, H)); m = 26
    cols = [('Pos', .1), ('1st', .225), ('2nd', .225), ('3rd', .225), ('Notes', .225)]
    for side, n in (('OFFENSE', 11), ('DEFENSE', 11)):
        bar(c, W, H, m, 'DEPTH CHART  -  ' + side, 'WEEK ______    VS ____________________')
        table(c, m, H - m - 40, W - 2 * m, cols, n, 40)
        footer(c, W); c.showPage()
    c.save()


def main():
    for f in ('scout-card-blank', 'scout-cards-4-per-page', 'play-sheet-rules-by-position', 'defensive-call-sheet'):
        shutil.copy(os.path.join(TPL, f + '.pdf'), os.path.join(OUT, f + '.pdf'))
    offensive_call_sheet(); defensive_game_plan(); personnel_call_sheet(); install_sheet(); wristband(); practice_script(); tendency_chart(); depth_chart()
    for f in sorted(os.listdir(OUT)):
        if f.endswith('.pdf'):
            subprocess.run(['pdftoppm', '-png', '-r', '50', '-f', '1', '-l', '1', '-singlefile', os.path.join(OUT, f), os.path.join(OUT, f[:-4])], check=True)
    print(sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()
