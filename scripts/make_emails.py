"""Branded feature emails for Juice Box Football.
Run: python3 scripts/make_emails.py  (writes emails/<n>-<slug>.html and .txt)
Pictures live in public/email/ and are served from the site, so the site must be deployed before sending.
Two tokens are left for the sending tool to fill: {{UNSUBSCRIBE_URL}} and {{MAIL_ADDRESS}}."""
import os, html
ROOT = os.path.join(os.path.dirname(__file__), '..')
OUT = os.path.join(ROOT, 'emails'); os.makedirs(OUT, exist_ok=True)
SITE = 'https://juiceboxfootball.cc'
INK, PURPLE, PAPER = '#161614', '#8b5cf6', '#f4f3ef'
FONT = "Arial,Helvetica,sans-serif"

EMAILS = [
 dict(slug='scout-cards', img='scout-card.jpg', alt='A Trips Right Dagger scout card against a Nickel front in Juice Box',
      subject='A scout card in two minutes', pre='Pick the formation, drop the front, tap a route.',
      kicker='Scout cards', head='A scout card in two minutes.',
      intro="Sunday nights used to mean drawing every scout card by hand. Here's the fast way to build one in Juice Box.",
      points=[('Pick the formation and the front', 'Twenty-plus offensive sets and the common fronts are one tap each. Save your opponent’s own sets to reuse all week.'),
              ('Tap a player, tap a route', 'Build a route or a whole concept once and it is one tap on any player, on any formation.'),
              ('Duplicate and flip', 'Trips Right becomes Trips Left with the routes mirrored, so you never draw the same look twice.')],
      cta='Build a card', close='What does your scout team need on a card that I’m missing? Hit reply.'),
 dict(slug='play-sheets', img='play-sheet.jpg', alt='A play sheet with two plays on top and each position’s rule underneath',
      subject='Draw it once. Print the rules.', pre='The card you already drew becomes a page with every position’s rule.',
      kicker='Play sheets', head='Draw it once. Print the rules.',
      intro="A play sheet takes the card you already drew and puts each position’s rule underneath it. No redrawing.",
      points=[('Rules by position', 'Line, X, Z, Y, H, RB, QB for offense. D-line, linebackers and secondary for defense. A card tagged Pass or Run starts with the right rows.'),
              ('Print for one group', 'Pick Line, Receivers, Backs, Linebackers or Secondary and only their rows print.'),
              ('Player copy', 'One checkbox leaves your coach notes off the page before it goes to players.')],
      cta='Make a play sheet', close='Find it under Create, then Play sheet.'),
 dict(slug='call-sheets', img='call-sheet.jpg', alt='A one-page defensive call sheet with calls sorted by down and distance',
      subject='Your Friday call sheet, filled for you', pre='Calls sorted by down and distance, straight from your playbook.',
      kicker='Call sheets', head='Your Friday call sheet, filled for you.',
      intro="Tag your calls once in the Playbook and the call sheet sorts them into the right boxes.",
      points=[('Offense and defense', 'Each side has its own sheet and its own situations: openers and shots for offense, pressures and change-ups for defense.'),
              ('Fill from your Playbook', 'Calls land by their tag: 3rd and long, red zone, vs trips. Fill from everything or from one tag.'),
              ('A two-page game plan', 'The defensive game plan layout color-codes every call by coverage so you can find it at a glance.')],
      cta='Open the call sheet', close='If a box has more calls than fit, the sheet tells you before you print.'),
 dict(slug='install-sheets', img='install-sheet.jpg', alt='An install sheet with four plays under a team-color title bar',
      subject='One install for every day of the week', pre='Monday’s install stays Monday’s. Tuesday gets its own.',
      kicker='Install sheets', head='One install for every day of the week.',
      intro="Pick the plays, print the page. Each install is saved by name, so Monday’s sheet is still there on Thursday.",
      points=[('2 to 12 plays a page', 'Tap plays from any file to fill the boxes, numbered or not.'),
              ('Saved by name', 'Monday Base Run, Tuesday Pass, Wednesday Situational. Switch between them, duplicate one, or start new.'),
              ('Your colors on top', 'A solid bar in your team color with your logo in both corners.')],
      cta='Build an install', close='It’s under Create, then Install sheet.'),
 dict(slug='playbook', img='playbook.jpg', alt='The Juice Box Playbook showing calls sorted by front and coverage',
      subject='Find any call in three taps', pre='Pressure, front, coverage. That’s the whole search.',
      kicker='Playbook', head='Find any call in three taps.',
      intro="Load your calls once. After that, any call is three taps away: pressure, front, coverage.",
      points=[('Bring your list', 'Upload a spreadsheet of calls, or add them one at a time. Offense and defense each get their own side.'),
              ('Attach the drawing', 'Send any card straight to its call, so the diagram and your coaching points open together.'),
              ('Share it with your staff', 'A view-only link lets your coaches open the playbook on any device.')],
      cta='Open your Playbook', close='Starting from a call sheet in Excel? Reply and I’ll tell you how to set the columns.'),
 dict(slug='scout-packets', img='packet.jpg', alt='The scout packet builder grouping cards by down',
      subject='Every 3rd and long, in one packet', pre='Filter your cards, group them, print. Or send them to PowerPoint.',
      kicker='Scout packets', head='Every 3rd and long, in one packet.',
      intro="You already filled in down and distance on your cards. The packet builder uses it.",
      points=[('Filter by anything', 'Down, distance, formation, front, field zone or your own tags, across one file or all of them.'),
              ('Grouped with title pages', 'Group by down or by front and each group gets its own cover page.'),
              ('Editable PowerPoint', 'Export the deck and every line and player is a real shape you can move in PowerPoint.')],
      cta='Build a packet', close='That’s Create, then Scout packet.'),
]

def e(s): return html.escape(s, quote=True)

def render(m, n):
    link = f"{SITE}/?ref=email-{m['slug']}"
    rows = ''.join(f'''<tr><td style="padding:0 0 16px 0;vertical-align:top;width:36px"><div style="width:26px;height:26px;border-radius:13px;background:{PURPLE};color:#ffffff;font:700 13px/26px {FONT};text-align:center">{i + 1}</div></td>
<td style="padding:0 0 16px 8px;font:15px/1.5 {FONT};color:#222222"><b style="color:#111111">{e(t)}</b><br>{e(b)}</td></tr>''' for i, (t, b) in enumerate(m['points']))
    h = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><title>{e(m['subject'])}</title></head>
<body style="margin:0;padding:0;background:{PAPER}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{PAPER}">{e(m['pre'])}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{PAPER}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e1dc">
<tr><td style="background:{INK};padding:18px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
  <td style="vertical-align:middle;width:44px"><img src="{SITE}/icon-192.png" width="40" height="40" alt="" style="display:block;border-radius:9px"></td>
  <td style="vertical-align:middle;padding-left:12px;font:700 18px {FONT};color:#ffffff;letter-spacing:-.2px">Juice Box Football</td>
  <td style="vertical-align:middle;text-align:right;font:700 11px {FONT};color:#b69cfb;letter-spacing:1.5px;text-transform:uppercase">{e(m['kicker'])}</td></tr></table>
</td></tr>
<tr><td style="background:{INK};padding:6px 28px 30px"><h1 style="margin:0;font:700 30px/1.15 {FONT};color:#ffffff;letter-spacing:-.6px">{e(m['head'])}</h1></td></tr>
<tr><td style="background:{INK};padding:0 20px 0"><a href="{link}"><img src="{SITE}/email/{m['img']}" width="560" alt="{e(m['alt'])}" style="display:block;width:100%;max-width:560px;height:auto;border-radius:10px 10px 0 0;border:1px solid #3a3a37;border-bottom:none"></a></td></tr>
<tr><td style="border-top:4px solid {PURPLE};padding:28px 28px 6px">
  <p style="margin:0 0 22px;font:16px/1.55 {FONT};color:#333333">{e(m['intro'])}</p>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%">{rows}</table>
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:{PURPLE};border-radius:8px"><a href="{link}" style="display:inline-block;padding:14px 28px;font:700 15px {FONT};color:#ffffff;text-decoration:none">{e(m['cta'])}</a></td></tr></table>
  <p style="margin:0 0 22px;font:15px/1.55 {FONT};color:#333333">{e(m['close'])}</p>
  <p style="margin:0 0 26px;font:14px/1.55 {FONT};color:#333333">Frankie Sutera<br><span style="color:#777777">Defensive Coordinator, Corner Canyon HS &middot; Builder of Juice Box</span></p>
</td></tr>
<tr><td style="background:#faf9f6;border-top:1px solid #e3e1dc;padding:16px 28px;font:12px/1.5 {FONT};color:#888888">
You're getting this because you have a Juice Box Football account or asked for the free coaching library. <a href="{{{{UNSUBSCRIBE_URL}}}}" style="color:#6d3fe0">Unsubscribe</a>.<br>Juice Box Football, {{{{MAIL_ADDRESS}}}}
</td></tr></table>
</td></tr></table></body></html>
'''
    t = f"""{m['head']}

{m['intro']}

""" + '\n'.join(f"{i + 1}. {a}: {b}" for i, (a, b) in enumerate(m['points'])) + f"""

{m['cta']}: {link}

{m['close']}

Frankie Sutera
Defensive Coordinator, Corner Canyon HS

Unsubscribe: {{{{UNSUBSCRIBE_URL}}}}
Juice Box Football, {{{{MAIL_ADDRESS}}}}
"""
    base = os.path.join(OUT, f"{n}-{m['slug']}")
    open(base + '.html', 'w').write(h); open(base + '.txt', 'w').write(t)

if __name__ == '__main__':
    for i, m in enumerate(EMAILS): render(m, i + 1)
    open(os.path.join(OUT, 'README.md'), 'w').write('# Feature emails\n\nSix emails, one feature each. Send one every week or two.\n\n| # | Subject | Preview line |\n|---|---|---|\n' + ''.join(f"| {i + 1} | {m['subject']} | {m['pre']} |\n" for i, m in enumerate(EMAILS)) + '\nBefore sending: replace `{{UNSUBSCRIBE_URL}}` and `{{MAIL_ADDRESS}}`. Pictures load from juiceboxfootball.cc/email/, so the site must be deployed first.\n\nRegenerate with `python3 scripts/make_emails.py`.\n')
    print(sorted(os.listdir(OUT)))
