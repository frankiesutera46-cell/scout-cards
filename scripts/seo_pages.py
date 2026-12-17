"""Static feature pages for search: juiceboxfootball.cc/<slug>/.
Run: python3 scripts/seo_pages.py  (writes public/<slug>/index.html and sitemap.xml)"""
import os, json, html, datetime

ROOT = os.path.join(os.path.dirname(__file__), '..')


def analytics():
    s = open(os.path.join(ROOT, 'index.html')).read()  # same PostHog snippet as the home page
    a = s.index('<!-- Analytics (PostHog)'); b = s.index('</script>', s.index('window.jbTrack=function(n,p)')) + 9
    return s[a:b]
SITE = 'https://juiceboxfootball.cc'
TODAY = datetime.date.today().isoformat()

CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{background:#161614;color:#e9e7e2;font:16px/1.6 'Inter Tight',system-ui,-apple-system,sans-serif}
a{color:#b69cfb}
.mono{font-family:'JetBrains Mono',Menlo,monospace}
nav{border-bottom:1px solid rgba(255,255,255,.08)}
.nav{max-width:1120px;margin:0 auto;padding:14px 24px;display:flex;align-items:center;gap:22px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:#fff;font-weight:800;font-size:19px;letter-spacing:-.02em}
.brand img{width:34px;height:34px}
.nav .links{display:flex;gap:18px;margin-left:12px;flex-wrap:wrap}
.nav .links a{font:600 11px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;color:#a8a59f;text-decoration:none}
.nav .links a:hover,.nav .links a.on{color:#fff}
.nav .cta{margin-left:auto}
.btn{display:inline-block;font:700 12px 'JetBrains Mono',monospace;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;padding:14px 22px;border-radius:8px;border:1px solid rgba(255,255,255,.2);color:#fff}
.btn.pri{background:#8b5cf6;border-color:#8b5cf6}
.btn.pri:hover{background:#7c4ae8}.btn:not(.pri):hover{background:rgba(255,255,255,.06)}
.nav .btn{padding:9px 14px;font-size:10px}
.btn small{display:block;font-size:10px;font-weight:500;letter-spacing:.06em;text-transform:none;opacity:.85;margin-top:4px}
main{max-width:1120px;margin:0 auto;padding:0 24px}
.hero{padding:72px 0 40px;text-align:center}
.eyebrow{font:700 11px 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#a98bfa;margin-bottom:14px}
h1{font-size:clamp(36px,5.6vw,62px);line-height:1.04;letter-spacing:-.035em;font-weight:800;color:#fff;max-width:900px;margin:0 auto 18px}
.lede{font-size:19px;max-width:700px;margin:0 auto 30px;color:#c7c4bd}
.btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.fine{font:12px 'JetBrains Mono',monospace;color:#8d8a84;margin-top:16px}
.shot{margin:44px auto 0;max-width:1000px}
.shot img{display:block;width:100%;height:auto;border-radius:12px;border:1px solid rgba(255,255,255,.1);box-shadow:0 24px 60px rgba(0,0,0,.5)}
.shot.paper img{max-width:460px;margin:0 auto;background:#fff}
section{padding:64px 0;border-top:1px solid rgba(255,255,255,.07)}
h2{font-size:clamp(26px,3.6vw,38px);line-height:1.12;letter-spacing:-.03em;font-weight:800;color:#fff;margin-bottom:22px}
h3{font-size:19px;color:#fff;margin-bottom:6px;letter-spacing:-.01em}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.step,.feat{background:#1e1e1c;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:22px}
.step b{display:inline-flex;width:30px;height:30px;border-radius:50%;background:#8b5cf6;color:#fff;align-items:center;justify-content:center;font:700 13px 'JetBrains Mono',monospace;margin-bottom:12px}
.feats{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
.step p,.feat p{color:#bdbab3;font-size:15px}
.prose p{max-width:760px;margin-bottom:14px;color:#cfccc5;font-size:17px}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}
th{font:700 11px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;color:#a8a59f}
td:last-child{color:#fff}
details{background:#1e1e1c;border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:16px 18px;margin-bottom:10px}
summary{cursor:pointer;font-weight:700;color:#fff}
details p{margin-top:10px;color:#c7c4bd}
.tpls{display:grid;grid-template-columns:repeat(2,1fr);gap:20px}
.tpl{background:#1e1e1c;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:12px}
.tpl img{width:100%;height:220px;object-fit:contain;background:#fff;border-radius:6px}
.tpl p{color:#bdbab3;font-size:15px;flex:1}
.final{text-align:center;padding:80px 0}
.related{display:flex;gap:10px;flex-wrap:wrap}
.related a{font:600 12px 'JetBrains Mono',monospace;text-decoration:none;border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:10px 14px;color:#e9e7e2}
footer{border-top:1px solid rgba(255,255,255,.08);padding:28px 24px;text-align:center;font:12px 'JetBrains Mono',monospace;color:#8d8a84}
footer a{color:#a8a59f;margin:0 8px;text-decoration:none}
.gate{background:#1e1e1c;border:1px solid rgba(139,92,246,.5);border-radius:14px;padding:26px;max-width:760px;margin:0 auto 34px}
.gate h3{font-size:22px;margin-bottom:6px}
.gate p{color:#bdbab3;font-size:15px}
.gate form{display:grid;grid-template-columns:1.4fr 1fr 1fr auto;gap:10px;margin-top:16px;align-items:end}
.gate label{display:block;font:600 10px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;color:#a8a59f;margin-bottom:6px}
.gate input,.gate select{width:100%;background:#161614;border:1px solid rgba(255,255,255,.18);border-radius:8px;color:#fff;font:15px 'Inter Tight',system-ui,sans-serif;padding:12px}
.gate input:focus,.gate select:focus{outline:2px solid #8b5cf6;outline-offset:1px}
.gate button{cursor:pointer;font-family:'JetBrains Mono',monospace}
.gate .fine{margin-top:12px;text-align:left}
.gate .err{color:#ff9d9d;font-size:14px;margin-top:10px;min-height:1em}
.gate.done{border-color:rgba(74,222,128,.5)}
.libgrp{font:700 11px 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#a98bfa;margin:34px 0 14px}
.tpls.lib{grid-template-columns:repeat(3,1fr)}
.tpl .btn.locked{background:transparent;border-color:rgba(255,255,255,.2);color:#a8a59f}
@media(max-width:820px){.steps,.feats,.tpls,.tpls.lib{grid-template-columns:1fr}.nav .links{display:none}.gate form{grid-template-columns:1fr}}
"""

NAV = [('scout-cards', 'Scout Cards'), ('play-sheets', 'Play Sheets'), ('playbook', 'Playbook'),
       ('defensive-playbook', 'Defense'), ('guides', 'Guides'), ('templates', 'Free Templates')]

PAGES = []


def page(**k): PAGES.append(k)


page(slug='scout-cards', kw='Football Scout Card Maker',
     title='Football Scout Card Maker for High School Coaches | Juice Box Football',
     desc='Make football scout cards in minutes. Pick a formation, overlay the defensive front, click routes and blocks, then print the whole deck for your scout team. Free for 7 days.',
     eyebrow='Football scout card maker', h1='Build the whole week’s scout cards in one sitting.',
     lede='Pick the formation, drop the front, put on your routes. Juice Box draws clean scout cards on any iPad, Chromebook or laptop and prints the full deck for your scout team.',
     img=('lp-scout', 1600, 950, 'Juice Box scout card editor showing Trips Right Dagger against a Nickel front'),
     steps=[('Pick a formation', '20+ offensive sets ready to go, from Doubles and Trips to Empty, Bunch and Unbalanced. Save your opponent’s sets to reuse all week.'),
            ('Overlay the front', 'Drop your defense on the card: 4-3 Over, Under, Odd, Bear, Nickel, Dime or your own saved fronts.'),
            ('Assign and print', 'Build your routes and concepts once, then one click puts them on any player. Print or export the whole deck to PDF.')],
     feats=[('Blocking scheme builder', 'Draw all five linemen at once, with combo and climb blocks branching off the first block.'),
            ('QB reads and option keys', 'Numbered read circles for the quarterback and a triangle or square around the read defender.'),
            ('Teaching cards with film', 'Put the card next to the clip and export one video for your players, at full length.'),
            ('Packets in one click', 'Filter by down and distance, formation or tag and print a scout packet for the week.'),
            ('Any number of players', 'Add or remove players for 7-on-7, 9-man or special teams looks.'),
            ('Your logo and colors', 'Every printout carries your program’s branding.')],
     prose=['A scout card shows the scout team exactly what to run: the formation, each player’s route or block and where the defense lines up. Most coaches still draw them by hand or fight with PowerPoint and Visio every Sunday night.',
            'Juice Box is built for that job only, so a card takes a couple of minutes instead of fifteen. The cards also feed your play sheets and your playbook, so you never draw the same play twice.'],
     compare=True,
     faq=[('What is a football scout card?', 'A scout card is a diagram the scout team holds up in practice so they can run the opponent’s play against your starters. It shows the formation, routes or blocks, and often the down and distance.'),
          ('Can I print scout cards?', 'Yes. Print one card or the whole deck, or export it to PDF or PowerPoint. Packets can be filtered by down and distance, formation or tag.'),
          ('Does it work on an iPad?', 'Yes. Juice Box runs in the browser on iPad, Chromebook, Mac and Windows, with nothing to install. Draw with a finger, an Apple Pencil or a mouse.'),
          ('Is there a free scout card template?', 'Yes. Download our free printable scout card templates, or try the app free for 7 days.')])

page(slug='play-sheets', kw='Football Play Sheet Maker',
     title='Football Play Sheet Maker: Install and Call Sheets | Juice Box Football',
     desc='Make football play sheets with 1, 2 or 4 plays per page and rules by position underneath. Your logo and colors, ready to print or share. Free for 7 days.',
     eyebrow='Football play sheet maker', h1='Install sheets and call sheets your players can actually read.',
     lede='Put 1, 2 or 4 plays on a page with each position’s rule underneath. Zoom and move every play, edit every word, and print it with your logo.',
     img=('lp-sheet', 600, 700, 'Play sheet with three plays and pass protection rules by position'), paper=True,
     steps=[('Pick a layout', 'One big play with notes, a 2-play stack with a rules table, or a 4-play grid.'),
            ('Drop in your plays', 'Choose cards you already drew. Zoom, reposition, tag and caption each one.'),
            ('Add rules by position', 'Start from run, pass or defense rows, then write each player’s assignment.')],
     feats=[('Rules by position', 'A table under the plays for each position’s rule and notes. Rename the columns to fit your terms.'),
            ('Edit any word on the sheet', 'Tap the title, a caption or a tag on the preview to change it.'),
            ('Print, PDF or PowerPoint', 'Hand it out at meetings, drop it into your install deck or send it to the staff.'),
            ('Send plays to the playbook', 'One tap adds the sheet to your playbook so you can find it later in three taps.')],
     prose=['A play sheet is the one-page version of a play: the diagram on top and what every player does underneath. It is what players study before an install and what coaches carry on the sideline.',
            'Because the sheet uses cards you already drew in Juice Box, a new sheet takes minutes. Change the card and the sheet updates with it.'],
     faq=[('How many plays fit on one sheet?', 'One, two or four. Each play can be zoomed and moved inside its box so the important part is large.'),
          ('Can I put assignments by position on the sheet?', 'Yes. The 2-play and 4-play layouts have a rules table with position, assignment and notes columns. Start from run, pass or defense presets.'),
          ('Can I use my school logo?', 'Yes. Use your team branding, the Juice Box look or upload a logo and color right on the sheet.')])

page(slug='playbook', kw='Football Playbook Software',
     title='Football Playbook Software: Find Any Call in 3 Taps | Juice Box Football',
     desc='Digital football playbook for offense and defense. Import your call list, find any play by formation and concept in three taps, and share a view-only link with your staff.',
     eyebrow='Football playbook software', h1='Your whole system, and any call in three taps.',
     lede='Load your call list once. Then find any play by play type, formation and concept, with the picture of the play right there. Share a view-only link with your staff.',
     img=('lp-playbook', 1600, 847, 'Playbook call finder filtered to Trips Right showing Dagger, Flood and Smash'),
     steps=[('Import your calls', 'Bring in your call list from a spreadsheet or CSV, or add calls one at a time.'),
            ('Attach the pictures', 'Add a card, a play sheet or a slide to each call. Several sheets per call is fine.'),
            ('Find and share', 'Tap play type, formation, concept. Send your staff a view-only link.')],
     feats=[('Offense and defense', 'Offense sorts by play type, formation and concept. Defense sorts by pressure, front and coverage.'),
            ('Search and tags', 'Tag calls for 3rd down, red zone or 2-minute and search by any word.'),
            ('View-only staff links', 'Your staff sees the book without an account and cannot change it. Turn the link off any time.'),
            ('Export a packet', 'Select calls and export them to PDF for a binder or install meeting.')],
     prose=['A football playbook is only useful if you can find the call you need fast. Binders and folders of slides make that slow. Juice Box treats the playbook as a call finder: every call is tagged by how coaches actually think about it.',
            'It works for any system. Your terms, your formations and your concepts come straight from your own call list.'],
     faq=[('Can I import my existing playbook?', 'Yes. Import your call list from a CSV or spreadsheet, then attach pictures from Juice Box cards, play sheets or your own slides.'),
          ('Can my staff see the playbook?', 'Yes. Create a view-only link. Staff do not need an account and cannot edit anything.'),
          ('Does it handle offense and defense?', 'Yes. Each coach can keep an offensive and a defensive book in the same account.')])

page(slug='defensive-playbook', kw='Defensive Football Playbook',
     title='Defensive Football Playbook Builder for Coordinators | Juice Box Football',
     desc='Build your defensive football playbook by front, coverage and pressure. Find any call in three taps, draw scout cards and print call sheets. Built by a high school DC.',
     eyebrow='Defensive football playbook', h1='A defensive playbook built the way a DC calls the game.',
     lede='Every call sorted by pressure, front and coverage. Base, sims, blitzes and twist games in one place, with the picture of each call and a call sheet ready for Friday.',
     img=('lp-playbook', 1600, 847, 'Juice Box playbook call finder'),
     steps=[('Load your calls', 'Import your defensive call list or add calls by hand: name, front, coverage, pressure type and who is coming.'),
            ('Find by structure', 'Tap Base, Sim or Blitz, then the front, then the coverage. Or flip it and pick coverage first.'),
            ('Get it on paper', 'Print call pictures for the binder and build call sheets by down and distance.')],
     feats=[('Front, then coverage, or the other way', 'Sort the book the way you think about it that week.'),
            ('Pressure types', 'Base, Sim, Blitz and Twist game, with who is coming on each call.'),
            ('Scout cards for the opponent', 'Draw the opponent’s offense against your fronts for the scout team.'),
            ('Free call sheet template', 'Download a printable defensive call sheet by down and distance.')],
     prose=['Juice Box was built by the defensive coordinator at Corner Canyon High School, the 2026 Utah 6A state champions. The defensive playbook is organized the way coordinators plan and call a game: structure first, then the pressure.',
            'Coverage families, pressure packages and fronts all live in one book that the whole staff can open from a link.'],
     faq=[('Can I sort calls by coverage first?', 'Yes. Switch between front-then-coverage and coverage-then-front with one tap.'),
          ('Can I split a call into two coverages?', 'Yes. List both, separated by a slash, and the call shows up under each coverage.'),
          ('Does it make defensive call sheets?', 'Download our free defensive call sheet template by down and distance, and build play sheets with defensive rules by position in the app.')])

page(slug='templates', kw='Free Football Scout Card Template',
     title='Free Football Scout Card, Play Sheet and Call Sheet Templates (PDF)',
     desc='Free printable football templates: blank scout cards, 4-per-page scout cards, a play sheet with rules by position and a defensive call sheet. PDF, no signup.',
     eyebrow='Free printable templates', h1='Free football scout card and play sheet templates.',
     lede='Printable PDFs for practice and game day. No signup, no email. When you\u2019re done drawing them by hand, Juice Box builds them for you.',
     templates=[('scout-card-blank', 'Blank scout card', 'One card per page with formation, play, down and distance, hash and personnel. Landscape, letter size.'),
                ('scout-cards-4-per-page', 'Scout cards, 4 per page', 'Four smaller cards on one sheet for a scout team binder or wristband cutouts.'),
                ('play-sheet-rules-by-position', 'Play sheet with rules by position', 'Two plays on top, each position’s rule underneath. Page 1 is run rows, page 2 is pass rows.'),
                ('defensive-call-sheet', 'Defensive call sheet', 'Calls by down and distance, red zone, goal line, 2-minute and pressures. Landscape.')],
     prose=['Every template prints on standard letter paper. Fill them in by hand, or try Juice Box free for 7 days and build the same sheets digitally with your logo, with plays you only draw once.'],
     faq=[('Are these templates really free?', 'Yes. Download and print as many as you want. No account or email needed.'),
          ('Can I make these digitally instead?', 'Yes. Juice Box builds scout cards, play sheets and call sheets on any device and prints them with your logo. It is free for 7 days.')])

page(slug='resources', kw='Free Football Coaching Resource Library',
     title='Free Football Coaching Resource Library: Call Sheets, Play Sheets, Scout Cards (PDF)',
     desc='A free library of printable football coaching sheets: offensive and defensive call sheets, a 2-page defensive game plan, install sheets, play sheets, scout cards, wristband cards, a practice script, a tendency chart and a depth chart.',
     eyebrow='Free coach resource library', h1='Every sheet a coordinator prints, free.',
     lede='Twelve printable PDFs for game week: call sheets, play sheets, install sheets, scout cards and more. Built by a defensive coordinator. Enter your email once and download them all.',
     library=[('Game day', [('defensive-call-sheet', 'Defensive call sheet', 'Calls by down and distance, red zone, goal line, 2-minute and pressures. Landscape.'),
                            ('defensive-game-plan', 'Defensive game plan, 2 pages', 'Page 1 is your calls by formation family. Page 2 is situations, keys, checks and halftime adjustments.'),
                            ('personnel-call-sheet', 'Call sheet by personnel, 2 pages', 'Page 1 is four personnel groups down the side and down and distance across the top, with a run/pass line in every cell. Page 2 is a red zone grid by field band, notes, short yardage, goal line and 2-minute. Landscape.'),
                            ('offensive-call-sheet', 'Offensive call sheet', 'Openers, every down and distance, red zone, goal line, 2-minute, backed up and shots.'),
                            ('wristband-cards', 'Wristband cards', 'Four cut-out cards per page, 30 numbered calls on each.')]),
              ('Install and practice', [('install-sheet', 'Install sheet', 'Six plays per page, each with a field, the look it is drawn against and coaching points.'),
                                        ('play-sheet-rules-by-position', 'Play sheet with rules by position', 'Two plays on top, each position’s rule underneath. Page 1 is run rows, page 2 is pass rows.'),
                                        ('practice-script', 'Practice script', 'Thirty numbered reps with hash, down and distance, personnel, formation, play and the defensive look.'),
                                        ('depth-chart', 'Depth chart', 'Offense and defense, three deep, with a notes column.')]),
              ('Scouting', [('scout-card-blank', 'Blank scout card', 'One card per page with formation, play, down and distance, hash and personnel.'),
                            ('scout-cards-4-per-page', 'Scout cards, 4 per page', 'Four smaller cards on one sheet for a scout team binder.'),
                            ('formation-tendency-chart', 'Formation tendency chart', 'Count, run and pass, strong and weak, and top plays for each opponent formation.')])],
     prose=['Every sheet prints on standard letter paper. Fill them in by hand, or try Juice Box free for 7 days and build the same sheets on your laptop with your logo, from plays you only draw once.'],
     faq=[('Is the library really free?', 'Yes. Enter your email once and download and print as many as you want.'),
          ('Why do you ask for my email?', 'So we can send you new sheets when we add them. You can unsubscribe at any time, and we do not share your address.'),
          ('Can I make these digitally instead?', 'Yes. Juice Box builds scout cards, play sheets, install sheets and call sheets and prints them with your logo. It is free for 7 days.')])

page(slug='youth', kw='Youth Football Playbook Maker', track='youth',
     title='Youth Football Playbook Maker for Volunteer Coaches | Juice Box Football',
     desc='Draw your youth football plays in minutes and print a sheet every kid can read. Starter plays included, works on an iPad, Chromebook or laptop, $15 a month and cancel when the season ends.',
     eyebrow='For youth football coaches', h1='Draw the play tonight. Hand every kid a sheet tomorrow.',
     lede='You have a day job and ninety minutes of practice. Juice Box draws clean plays fast, prints one page per play with each position’s job underneath, and keeps your whole playbook in one place.',
     img=('lp-scout', 1600, 950, 'Juice Box play editor showing a formation with routes against a defensive front'),
     steps=[('Start from a play', 'Copy a starter play from the built-in library or pick a formation and draw your own with a finger, an Apple Pencil or a mouse.'),
            ('Write each kid’s job', 'Put the play on a sheet with one line per position: who to block, where to run, what to watch.'),
            ('Print or share', 'Print the packet for practice, or send your assistants and parents a view-only link.')],
     feats=[('Starter play library', 'Runs, passes, play action, screens, coverages and pressures already drawn. Copy one into your file and change it to fit your team.'),
            ('Sheets kids can read', 'One, two or four plays on a page with a rules table by position underneath. Big diagrams, plain words.'),
            ('8-man, 9-man and 7-on-7', 'Add or remove players on any formation and save it as your own, so the drawing matches the game you play.'),
            ('A game-day call sheet', 'Sort your calls by situation so you are not flipping through a binder with the play clock running.'),
            ('One playbook for the staff', 'Assistants open a view-only link with no account. Everyone teaches the same play the same way.'),
            ('Your team name and colors', 'Every printout carries your logo and colors, so it looks like it came from a real program.')],
     prose=['Most youth coaches draw plays on notebook paper, a whiteboard photo or a slide deck built at midnight. It works until you need twelve copies, a new assistant, or the same play flipped the other way.',
            'Juice Box was built by a high school defensive coordinator for the weekly work of drawing and printing football. The same tool works for a team of nine-year-olds: fewer plays, bigger pictures, and a sheet each kid can take home.',
            'You do not need a big playbook. Six runs, four passes and one defense, drawn clearly and repped every week, beats forty plays nobody remembers.'],
     faq=[('How much does it cost?', 'One coach is $15 a month or $150 a year, and every plan has every feature. Pay monthly and cancel when your season ends. The first 7 days are free with no card.'),
          ('Do I need to be good with computers?', 'No. Pick a formation, tap a player and tap a route or a block. Most coaches draw their first play in a few minutes.'),
          ('Does it work for 8-man, 9-man or flag?', 'Yes. Remove players from any formation to match your format and save it as your own formation to reuse.'),
          ('Can my assistant coaches and parents see the plays?', 'Yes. Share a view-only playbook link, or print the sheets or export them to PDF. People with the link do not need an account and cannot change anything.'),
          ('Can I use it on an iPad at practice?', 'Yes. It runs in the browser on iPad, Chromebook, Mac and Windows with nothing to install. It needs an internet connection, so print your sheets before you go to a field with no signal.'),
          ('Is this for tackle only?', 'It is built for tackle football, 11-man first. Coaches also use it for smaller formats by removing players.')])

RELATED = {p['slug']: [(q['slug'], q['kw']) for q in PAGES if q['slug'] != p['slug']] for p in PAGES}


def e(s): return html.escape(s, quote=True)


def render(p):
    slug = p['slug']; url = f'{SITE}/{slug}/'
    nav = ''.join(f'<a href="/{s}/"{" class=on" if s == slug else ""}>{t}</a>' for s, t in NAV)
    out = [f'''<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{e(p['title'])}</title>
<meta name="description" content="{e(p['desc'])}"/>
<link rel="canonical" href="{url}"/>
<meta name="robots" content="index,follow,max-image-preview:large"/>
<meta property="og:type" content="website"/><meta property="og:site_name" content="Juice Box Football"/>
<meta property="og:title" content="{e(p['title'])}"/><meta property="og:description" content="{e(p['desc'])}"/>
<meta property="og:url" content="{url}"/><meta property="og:image" content="{SITE}/og-image.png"/>
<meta name="twitter:card" content="summary_large_image"/>
<link rel="icon" type="image/svg+xml" href="/jb-icon.svg"/><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"/>
<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap"/>
<style>{CSS}</style>
{analytics()}
''']
    faq_ld = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in p['faq']]}
    crumbs = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Juice Box Football', 'item': SITE + '/'},
        {'@type': 'ListItem', 'position': 2, 'name': p['kw'], 'item': url}]}
    out.append(f'<script type="application/ld+json">{json.dumps(faq_ld)}</script>\n<script type="application/ld+json">{json.dumps(crumbs)}</script>\n</head><body>')
    out.append(f'''<nav><div class="nav"><a class="brand" href="/"><img src="/jb-icon.svg" alt="" width="34" height="34"/>Juice Box</a>
<div class="links">{nav}<a href="/#lp-pricing">Pricing</a></div>
<a class="btn pri cta" href="/?signup">Start Free Trial</a></div></nav>
<main>
<header class="hero"><div class="eyebrow">{e(p['eyebrow'])}</div><h1>{e(p['h1'])}</h1><p class="lede">{e(p['lede'])}</p>
''' + ('''<div class="btns"><a class="btn pri" href="#get">Get the free library<small>12 printable PDFs</small></a></div>''' if p.get('library') else '''<div class="btns"><a class="btn pri" href="/?signup">Start 7-Day Free Trial<small>No card needed</small></a></div>
<p class="fine">7 days free &middot; Every feature &middot; iPad, Chromebook, Mac or PC</p>'''))
    if p.get('img'):
        n, w, h, alt = p['img']
        out.append(f'<div class="shot{" paper" if p.get("paper") else ""}"><picture><source srcset="/{n}.webp" type="image/webp"/><img src="/{n}.jpg" width="{w}" height="{h}" alt="{e(alt)}"/></picture></div>')
    out.append('</header>')
    if p.get('templates'):
        cards = ''.join(f'''<div class="tpl"><img src="/templates/{f}.png" alt="{e(t)} template preview" loading="lazy"/><h3>{e(t)}</h3><p>{e(d)}</p>
<a class="btn pri" href="/templates/{f}.pdf" download data-tpl="{f}">Download PDF</a></div>''' for f, t, d in p['templates'])
        out.append(f'<section><h2>Download the templates</h2><div class="tpls">{cards}</div></section>')
    if p.get('library'):
        grp = ''
        for g, items in p['library']:
            cards = ''.join(f'''<div class="tpl"><img src="/resources/{f}.png" alt="{e(t)} preview" loading="lazy"/><h3>{e(t)}</h3><p>{e(d)}</p>
<a class="btn locked" href="#get" data-lib="{f}">Enter email to download</a></div>''' for f, t, d in items)
            grp += f'<div class="libgrp">{e(g)}</div><div class="tpls lib">{cards}</div>'
        out.append(f'''<section id="get"><div class="gate" id="libGate"><h3 id="libHead">Unlock all 12 sheets</h3><p id="libSub">One email, every PDF. We will send you new sheets when we add them.</p>
<form id="libForm" novalidate><div><label for="libEmail">School email</label><input id="libEmail" type="email" autocomplete="email" placeholder="coach@school.org" required/></div>
<div><label for="libSchool">School (optional)</label><input id="libSchool" type="text" autocomplete="organization"/></div>
<div><label for="libRole">Role (optional)</label><select id="libRole"><option value="">Choose</option><option>Head coach</option><option>Defensive coordinator</option><option>Offensive coordinator</option><option>Position coach</option><option>Other</option></select></div>
<button class="btn pri" id="libGo" type="submit">Unlock</button></form>
<div class="err" id="libErr" role="alert"></div>
<p class="fine">Juice Box Football will email you about new sheets and the app. Unsubscribe any time. <a href="/privacy.html">Privacy</a></p></div>
{grp}</section>''')
    if p.get('steps'):
        st = ''.join(f'<div class="step"><b>{i + 1}</b><h3>{e(t)}</h3><p>{e(d)}</p></div>' for i, (t, d) in enumerate(p['steps']))
        out.append(f'<section><h2>How it works</h2><div class="steps">{st}</div></section>')
    out.append('<section class="prose"><h2>' + ('Why coaches use it' if not (p.get('templates') or p.get('library')) else 'Print them or build them') + '</h2>' + ''.join(f'<p>{e(x)}</p>' for x in p['prose']) + '</section>')
    if p.get('feats'):
        ft = ''.join(f'<div class="feat"><h3>{e(t)}</h3><p>{e(d)}</p></div>' for t, d in p['feats'])
        out.append(f'<section><h2>What you get</h2><div class="feats">{ft}</div></section>')
    if p.get('compare'):
        out.append('''<section><h2>Juice Box vs. the old way</h2><table><thead><tr><th></th><th>By hand</th><th>PowerPoint / Visio</th><th>Juice Box</th></tr></thead><tbody>
<tr><td>Time per card</td><td>10&ndash;15 min</td><td>10+ min</td><td>A couple of minutes</td></tr>
<tr><td>Defensive front overlay</td><td>Draw it every time</td><td>Copy and paste</td><td>One click</td></tr>
<tr><td>Works on iPad and Chromebook</td><td>Paper only</td><td>Built for desktop</td><td>Any browser</td></tr>
<tr><td>Reuse on play sheets and playbook</td><td>No</td><td>Copy by hand</td><td>Automatic</td></tr></tbody></table></section>''')
    fq = ''.join(f'<details><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in p['faq'])
    out.append(f'<section><h2>Questions coaches ask</h2>{fq}</section>')
    rel = ''.join(f'<a href="/{s}/">{e(t)}</a>' for s, t in RELATED[slug])
    out.append(f'<section><h2>More from Juice Box</h2><div class="related">{rel}</div></section>')
    out.append('''<div class="final"><h2>Less drawing. More coaching.</h2><p class="lede">Every feature free for 7 days.</p>
<div class="btns"><a class="btn pri" href="/?signup">Start 7-Day Free Trial<small>No card needed</small></a></div></div>
</main>
<footer><a href="/">Home</a><a href="/guides/">Guides</a><a href="/scout-cards/">Scout Cards</a><a href="/play-sheets/">Play Sheets</a><a href="/playbook/">Playbook</a><a href="/templates/">Free Templates</a><a href="/resources/">Free Library</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><br/><br/>&copy; 2026 Juice Box Football</footer>
<script>document.querySelectorAll('[data-tpl]').forEach(function(a){a.addEventListener('click',function(){window.jbTrack('template_download',{file:a.dataset.tpl})})});</script>
<script>(function(){var f=document.getElementById('libForm');if(!f)return;
var API='https://lstjgirrhyweokamvcid.supabase.co/rest/v1/jb_leads',KEY='sb_publishable_lsUuOyO87RSJB87zQuQP5w_0NJ0W99v';
var err=document.getElementById('libErr'),go=document.getElementById('libGo');
function has(){try{return localStorage.getItem('jbLib')==='1'}catch(x){return false}}
function unlock(){document.querySelectorAll('[data-lib]').forEach(function(a){a.href='/resources/'+a.dataset.lib+'.pdf';a.setAttribute('download','');a.textContent='Download PDF';a.className='btn pri';
a.addEventListener('click',function(){window.jbTrack('resource_download',{file:a.dataset.lib})})});
document.getElementById('libGate').classList.add('done');document.getElementById('libHead').textContent='You are in. Download anything below.';
document.getElementById('libSub').textContent='These links stay unlocked on this device.';f.style.display='none';err.textContent=''}
if(has())unlock();
f.addEventListener('submit',function(ev){ev.preventDefault();
var em=document.getElementById('libEmail').value.trim().toLowerCase();
if(!/^[^@ ]+@[^@ ]+[.][^@ ]{2,}$/.test(em)){err.textContent='Enter a valid email address.';document.getElementById('libEmail').focus();return}
go.disabled=true;go.textContent='Saving';err.textContent='';
var body={email:em,school:document.getElementById('libSchool').value.trim().slice(0,120)||null,role:document.getElementById('libRole').value||null,source:'resources'};
fetch(API,{method:'POST',headers:{'Content-Type':'application/json',apikey:KEY,Authorization:'Bearer '+KEY,Prefer:'return=minimal'},body:JSON.stringify(body)})
.then(function(r){if(r.ok||r.status===409){try{localStorage.setItem('jbLib','1')}catch(x){}window.jbTrack('resource_unlock',{role:body.role||''});unlock()}else throw new Error(r.status)})
.catch(function(){go.disabled=false;go.textContent='Unlock';err.textContent='That did not save. Check your connection and try again.';window.jbTrack('resource_unlock_failed',{})})})})();</script>
</body></html>
''')
    doc = '\n'.join(out)
    if p.get('track'):
        doc = doc.replace('href="/?signup"', 'href="/?signup&amp;utm_source=' + p['track'] + '"')
    return doc


def main():
    for p in PAGES:
        d = os.path.join(ROOT, 'public', p['slug']); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w').write(render(p))
    try:
        import guides; gu = [('guides/', '0.8', 'monthly')] + [('guides/' + g['slug'] + '/', '0.7', 'monthly') for g in guides.GUIDES]
    except Exception as ex:
        print('guides not in sitemap:', ex); gu = []
    urls = [('', '1.0', 'weekly')] + [(p['slug'] + '/', '0.8', 'monthly') for p in PAGES] + gu + [('privacy.html', '0.2', 'yearly'), ('terms.html', '0.2', 'yearly')]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f'  <url><loc>{SITE}/{u}</loc><lastmod>{TODAY}</lastmod><changefreq>{c}</changefreq><priority>{pr}</priority></url>' for u, pr, c in urls]
    sm.append('</urlset>')
    open(os.path.join(ROOT, 'sitemap.xml'), 'w').write('\n'.join(sm) + '\n')
    print('wrote', [p['slug'] for p in PAGES])


if __name__ == '__main__':
    main()
