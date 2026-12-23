"""How-to guides: juiceboxfootball.cc/guides/ and /guides/<slug>/.
Run: python3 scripts/guides.py   (writes public/guides/**/index.html; seo_pages.py adds them to sitemap.xml)

Each guide: a video slot (hidden until VIDEO has a YouTube id), numbered steps with a screenshot,
then the matching questions from the in-app Help list (read from app.js, so the answers stay in step).
Screenshots come from the demo: python3 ~/tools/guide_shots.py <dist> <port>  -> public/guides/img/.
To change a video: put a YouTube id (the part after watch?v=) or a /guides/video/<slug>.mp4 path in VIDEO['slug'] and re-run this script.
"""
import os, json, html, re, subprocess, sys

ROOT = os.path.join(os.path.dirname(__file__), '..')
sys.path.insert(0, os.path.dirname(__file__))
from seo_pages import CSS as BASE_CSS, analytics, SITE  # same look and analytics as the feature pages

# One video per guide: a YouTube id (the part after watch?v=), or a path to a video on this site such as
# '/guides/video/scout-cards.mp4' (its poster is the same path ending in .jpg). Empty = no video (no slot).
# The site's own videos are silent, captioned walk-throughs recorded from the demo;
# swap in a YouTube id when Frankie records his own.
VIDEO = {
    'import-playbook': '', 'shifts-bubbles-text': '', 'slides-and-powerpoint': '',
    'scout-cards': '/guides/video/scout-cards.mp4', 'routes-and-blocking': '/guides/video/routes-and-blocking.mp4', 'hudl-import': '/guides/video/hudl-import.mp4', 'playbook': '/guides/video/playbook.mp4', 'play-sheets': '/guides/video/play-sheets.mp4',
    'install-sheets': '/guides/video/install-sheets.mp4', 'call-sheets': '/guides/video/call-sheets.mp4', 'teaching-cards': '/guides/video/teaching-cards.mp4', 'practice-mode': '/guides/video/practice-mode.mp4', 'practice-scripts': '/guides/video/practice-scripts.mp4',
    'game-week': '/guides/video/game-week.mp4', 'staff-and-sharing': '', 'library-and-files': '/guides/video/library-and-files.mp4',
}


def help_qa():
    """The in-app Help list (JB_HELP_QA in app.js), as {question: answer_html}."""
    js = r"""var s=require('fs').readFileSync(process.argv[1],'utf8');var a=s.indexOf('var JB_HELP_QA=[');var b=s.indexOf('];',a);
var arr=eval(s.slice(a+15,b+1));console.log(JSON.stringify(arr.map(function(o){return [o.q,o.a]})))"""
    out = subprocess.run(['node', '-e', js, os.path.join(ROOT, 'app.js')], capture_output=True, text=True, check=True).stdout
    return dict(json.loads(out))


GUIDES = []


def guide(**k): GUIDES.append(k)


# step = (title, text, image or None). Images: 'name' = /guides/img/name.(webp|jpg), '/x' = a site image /x.(webp|jpg)
guide(slug='scout-cards', group='Draw', title='Build a scout card', time='5 min',
      lede='Pick a formation, overlay the front, draw the routes and blocks, then print the deck for your scout team.',
      steps=[('Start a card', 'Open a file in the Library on the right and tap + Card at the bottom. In the left panel, type the play name and down and distance under Details. Tap L, M or R above the play to set the hash.', 'scout-1'),
             ('Pick the formation and front', 'Under Offense in the left panel, tap a formation. Under Defense, tap a front. Drag any player to move him; Reset puts everyone back where the formation starts them.', None),
             ('Draw routes and blocks', 'Tap a player to open his menu. Drag from the green dot to draw a route leg, then drag again for the next leg. Block, Label and Color are in the same menu.', 'scout-2'),
             ('Pick the view', 'Under View, choose Offense (offense on the bottom) or Defense (defense on the bottom). Each card keeps its own view, so prints and sheets show every card the way it was built.', None),
             ('Print or export', 'Export > Print / PDF for this card, the whole file or the cards you pick. PNG saves a picture, Copy play puts it on your clipboard to paste, and Editable PowerPoint makes every player and route a real shape.', 'scout-3')],
      qs=['How do I draw a route?', 'How do I move players?', 'How do I add or remove players?', 'How do I change a player’s number, label or color?',
          'How do I change the hash?', 'How do I flip a play?', 'How do I make the defense X\'s or circles?', 'How do I change what the end zone says?', 'How do I add a grid or line to gain?', 'How do I switch between the offense and defense view?', 'How do I save my own formation or front?',
          'How do I print my cards or save them as a PDF?', 'How do I save a card as an image?', 'How do I export to PowerPoint and edit the play there?', 'How do I show a card full screen?'])

guide(slug='routes-and-blocking', group='Draw', title='Routes, concepts and blocking', time='6 min',
      lede='Build a route, a whole concept or a blocking scheme once, then put it on any card with one tap.',
      steps=[('Open the Build menu', 'Build in the top bar has the Route editor, Blocking schemes and Cards from a spreadsheet.', 'routes-1'),
             ('Draw an option route', 'On the field, tap the receiver and draw his route up to the break. Then drag from the purple Option tab for each way he can go. They come out dashed; tap one to make it solid or remove it, and pull its grey dot to curve it.', 'option-1'),
             ('Save a route', 'In the Route editor, draw the route on the yard grid, name it and Save. It shows on every receiver’s Routes tab and lands flipped to his side.', 'routes-2'),
             ('Draw the line’s blocking', 'Blocking schemes: pick the play side, start from Inside zone, Outside zone, Power, Counter, Pass pro or Drive, and tap linemen to change their steps. All five draw at once.', 'routes-3'),
             ('Save a whole concept', 'Draw the routes and blocks on a card, then in the left panel under My concepts tap + Save this play. On any other card, one tap puts every route on by position.', None),
             ('Save a coverage', 'Draw the zones with the Zone tool, or pull a line from each defender and end it in a coverage bubble. Then under My coverages tap + Save this coverage. One tap puts it on any card.', None)],
      qs=['How do I use the route editor?', 'How do I save a route to reuse it?', 'Where are the built-in routes?', 'How do I save a concept (a whole play) to reuse it?', 'How do I save a coverage to reuse it?',
          'How do I draw blocking for the offensive line?', 'How do I make block bars flat instead of tilted?', 'How do I add an option or choice route?',
          'How do I draw a curved line?', 'How do I make a line dashed?', 'How do I draw a motion line?', 'How do I add QB read numbers (progression)?',
          'How do I mark the option read man with a triangle or square?', 'How do I delete or rename a saved route?'])

guide(slug='shifts-bubbles-text', group='Draw', title='Shifts, coverage bubbles and text boxes', time='4 min',
      lede='Show where a player started, where a defender’s area is, and the rule that goes with it, right on the drawing.',
      steps=[('Show a shift', 'Tap the player, open Shift and tap Show a shift. Then drag him to where he shifts to. A dotted circle with his letter stays where he started, and his route comes along with him.', 'shift-1'),
             ('Bend the path', 'Pull the small dot on the dotted path to bend it around another player. Drag the dotted circle to change where he started. Remove shift takes it off. Defenders work the same way.', None),
             ('Add a coverage bubble', 'Pick the Pen, then Coverage bubble in the strip, and drag from a defender to his area. Tap the bubble and drag its squares to stretch it. You can also tap a defender with a line and pick the bubble under Line.', 'bubble-1'),
             ('Put a rule in a colored box', 'Pick the Text tool, choose a box color in the strip, tap the field and type. Press Enter for a new line. Tap any text later to change its box, color or size.', 'textbox-1'),
             ('Save the coverage', 'Under My coverages in the left panel, tap + Save this coverage. The defenders’ lines and bubbles are saved with it.', None)],
      qs=['How do I show a shift?', 'How do I draw a coverage bubble from a defender?', 'How do I draw a coverage zone?', 'How do I put text in a colored box?', 'How do I add text to the field?',
          'How do I save a coverage to reuse it?'])

guide(slug='import-playbook', group='Draw', title='Bring over your Hudl playbook, or any other', time='4 min',
      lede='Save the playbook you already have as a PDF, drop it in, and every play comes back as a card you can edit.',
      steps=[('Save it as a PDF', 'In Hudl, print the playbook or install and save it as a PDF. In PowerPoint or Google Slides, export or download it as a PDF. Clean screenshots (PNG or JPG) work too.', None),
             ('Open Import your playbook', 'Build > Import your playbook, then choose the file or drop it in. It is read on your device and not uploaded.', 'import-1'),
             ('Check each page next to its card', 'Your page is on the left and the card is on the right. Untick the ones you don’t want and fix any names. Cards marked From a picture need a closer look.', 'import-2'),
             ('Import', 'Name the file, pick a folder if you want one, and tap Import. The plays open as normal cards: move players, change routes, print them or put them on a play sheet. Assignments from Hudl are in the card’s notes on the Play sheet.', None),
             ('Trace what it can’t read', 'A page with no play found can still come in as a picture behind an empty card. Drag the players onto it, draw the lines, then tap Remove page above the field.', None)],
      qs=['How do I bring over my Hudl playbook?'])

guide(slug='hudl-import', group='Draw', title='Turn a Hudl breakdown into scout cards', time='4 min',
      lede='Export your opponent’s breakdown from Hudl, drop it in, and Juice Box makes a card for every play.',
      steps=[('Export from Hudl', 'In Hudl, export the playlist breakdown as a spreadsheet (.xlsx or .csv) with the formation, play, hash and down and distance columns.', None),
             ('Open Cards from a spreadsheet', 'Build > Cards from a spreadsheet, then pick the file.', 'hudl-1'),
             ('Check the matches', 'Juice Box matches each formation and play to the ones you have saved. Anything it can’t match still gets a named card with an orange dot, ready for you to draw. Defensive front and coverage rows make defense cards.', None),
             ('Read the tendencies', 'Create > Tendencies counts every snap in the sheet: how often each formation comes up and the plays out of it, next to your drawings. Edit formations & plays takes things out of the counts or combines two names. Print it for the staff.', None)],
      qs=['How do I turn a Hudl breakdown into scout cards?', 'How do I see an opponent\'s tendencies?', 'How do I take a play or formation out of the tendencies, or combine two?'])

guide(slug='playbook', group='Organize', title='Set up your Playbook', time='6 min',
      lede='Load your call list once, then find any call by play type, formation and concept in three taps, with the picture right there.',
      steps=[('Open the Playbook', 'Tap Playbook in the top bar. Offense, Defense and Special teams each have their own side, plus a Dictionary for your staff’s terms.', '/lp-playbook'),
             ('Import your calls', 'Playbook > Import: upload your call list as a CSV (a blank template is in the Import window), then your playbook PDF. Each call with a slide number gets that page as its picture.', None),
             ('Add cards from the editor', 'On any card, tap the small arrow next to Playbook, then Add this card to Playbook. The formation, concept and play type fill in from the card.', None),
             ('Add a whole file at once', 'In the Library, tap Select, tick your plays or Select all, then To Playbook. Each one goes in under its own name with its picture.', None),
             ('Share it with your staff', 'Tap Share in the Playbook for a view-only link. Your staff need no account and can’t change anything.', None)],
      qs=['How do I import my call list?', 'How do I merge two names for the same formation (Trips Right and Trips Rt)?', 'How do I find a call in my playbook?', 'How do I add the card I am on to my Playbook?', 'How do I add several plays to the Playbook at once?', 'Where do kicks and punts go in the Playbook?',
          'Can I open a Playbook call back in the card editor?', 'How do I edit the notes on a play sheet that is already in my Playbook?', 'How do I share my playbook with my staff?'])

guide(slug='play-sheets', group='Create', title='Make a play sheet', time='5 min',
      lede='One page per play, or up to six: the diagram on top and every player’s job underneath, with your logo.',
      steps=[('Open the play sheet', 'Open the file with the plays, then Create > Play sheet.', 'playsheet-1'),
             ('Pick a layout', 'One play with notes or tables, 2 or 4 plays with rules by position, drawings only with 1, 2, 4 or 6 plays, a Special teams sheet, or Position install for one group.', None),
             ('Make one for a position group', 'Pick Position install and choose the group. They stay bold, everyone else on that side fades, and your headline and rules run big down the right. Each group keeps its own rules, so one play can make a sheet for every coach.', 'posinstall-1'),
             ('Fill it in', 'Pick the plays, zoom and drag each one in its box, and type the notes. Tap any words on the preview to jump to the box that edits them.', None),
             ('Print or send it', 'Download a PDF or PNG, add it to your Playbook, or send it to a coach. Choose a group under Print for to print only that group’s rows.', None)],
      qs=['How do I make a play sheet?', 'What play sheet layouts are there?', 'How do I make a play sheet with assignments by position?', 'How do I put two plays on one page?',
          'How do I put a package of plays on one page?', 'How do I show one call against four formations?', 'How do I zoom in on a play on the play sheet?',
          'How do I make an install sheet for one position group?', 'Can I bold words on a play sheet?', 'How do I print a play sheet for one position group or for players?', 'How do I add my team logo and colors?'])

guide(slug='install-sheets', group='Create', title='Make an install sheet', time='3 min',
      lede='Every play for the day on one page, the same size and in the same spot, ready to print.',
      steps=[('Open the install sheet', 'Create > Install sheet. Pick 2, 4, 6, 8, 10 or 12 boxes and type a title.', None),
             ('Add the plays', 'Tap + Add plays, pick them in order (they show with a picture), and tap Add. Tap a box first to start filling from that box.', 'install-1'),
             ('Set the look', 'Layout draws every play as each card is set, to scale, or condensed. Center plays lines up plays on the left and right hash. Titles, Card headers and Spacing turn on and off.', 'install-2'),
             ('Print it', 'Print / PDF. The install is saved with the file by its title; + New install starts another day’s.', None)],
      qs=['How do I make an install sheet?', 'How do I add my team logo and colors?'])

guide(slug='slides-and-powerpoint', group='Create', title='Put plays in Google Slides or PowerPoint', time='3 min',
      lede='Paste a play as a picture in seconds, or bring it in as shapes you can move and redraw.',
      steps=[('Paste a picture', 'Open the card and tap Export > Copy play. Go to your slide and paste with Ctrl+V (Command+V on a Mac). It works in Google Slides, PowerPoint, documents and email.', 'slides-1'),
             ('Bring it into Google Slides as shapes', 'Export > Google Slides saves your plays as a file and shows the steps. In your deck choose File > Import slides, upload that file and pick the plays.', 'slides-2'),
             ('Use PowerPoint or Keynote', 'Export > Editable PowerPoint gives you one slide per card. Pick Title and notes, or Play card only to fill the slide with the card.', None),
             ('Edit the play on the slide', 'Every player, route, block and label is its own shape. Drag a player to move him, or right-click a route in PowerPoint and choose Edit Points to bend it. Changes there don’t come back into Juice Box.', None)],
      qs=['How do I put a play in Google Slides or PowerPoint?', 'How do I export to PowerPoint and edit the play there?', 'How do I save a card as an image?'])

guide(slug='call-sheets', group='Create', title='Make a call sheet or wristband', time='5 min',
      lede='Your calls by situation on one page: by box, by color band, by personnel or a two-page defensive game plan.',
      steps=[('Open the call sheet', 'Create > Call sheet, then pick Offense or Defense at the top and a layout.', 'callsheet-1'),
             ('Type your calls', 'One call per line in each box. Rename any box. Fill pulls calls from your cards and Playbook.', None),
             ('Download it', 'Download a PDF or PNG. Each side is saved with the file.', None),
             ('Make wristbands', 'Create > Wristband cards: pick Call list or Diagrams and the window size of your band.', None)],
      qs=['How do I make a call sheet?', 'Why does my call sheet say Prints small or Too many calls?', 'How do I make a color-coded call sheet?', 'Can I build a call sheet by personnel?',
          'How do I make a two-page defensive game plan call sheet?', 'How do I make wristband cards?'])

guide(slug='teaching-cards', group='Create', title='Make a teaching card video', time='4 min',
      lede='The play card next to the film clip, in one video your players can watch on their phones.',
      steps=[('Open the teaching card', 'Open the card, then Create > Teaching card.', 'teaching-1'),
             ('Add the clip', 'Tap Choose film clip / photo and pick an MP4 or MOV, like an iPhone or Hudl clip.', None),
             ('Set it up', 'Pick 9:16, 16:9 or 1:1, set the title bar and caption, and drag the Play / film size and Zoom sliders.', None),
             ('Create the video', 'Tap Create Video. It runs as long as the clip and saves or shares when it’s done. Save PNG makes a picture instead.', None)],
      qs=['How do I export a video with a play card?', 'How do I make the video longer or shorter?', 'How do I show more of the play or more of the film in a teaching card?',
          'How do I zoom in on the play or the film?', 'How do I change the title on a teaching card?', 'How do I save a teaching card as a picture?'])

guide(slug='practice-mode', group='Practice', title='Run practice from your cards', time='2 min',
      lede='One card at a time, full screen, for the scout team on the field.',
      steps=[('Start practice mode', 'Open the file, then Practice > Practice mode. It starts on the card you had open.', 'practice-1'),
             ('Run the reps', 'Swipe or use the arrows. Repeat runs a card again, Flip shows it to the other side, and Flag marks a rep to fix later (flagged cards get a red mark in the file).', None),
             ('Jump around', 'All plays shows every card in the file; you can also open another file or the Juice Box Library from there.', None)],
      qs=['How do I run practice from the cards?', 'How do I show a card full screen?', 'Does it work with no signal on the field?'])

guide(slug='practice-scripts', group='Practice', title='Build a practice script', time='5 min',
      lede='Periods, reps and plays in order, printed for the staff or run straight in Practice mode.',
      steps=[('Open the script builder', 'Practice > Practice script. Name it and set the date.', None),
             ('Add periods', 'Tap a period (Indy, Inside run, 7 on 7, Team, Red zone and more) to add it, then pick the plays for each rep.', 'script-1'),
             ('Run or share it', 'Print it, Run it in Practice mode, send it to your staff, or upload a script from a spreadsheet.', None)],
      qs=['How do I build a practice script?', 'How do I run practice from the cards?'])

guide(slug='game-week', group='Practice', title='Plan the week on the Game week board', time='4 min',
      lede='The game, the days to kickoff, the scripts by day, the sheets and the staff notes for the week in one place.',
      steps=[('Make a file a game week', 'Open the file for the opponent, then Practice > Game week (or Game week on the file in the Library). Add the opponent, date and time.', '/lp-week'),
             ('Put the week together', 'Scripts by day, the install and call sheets in the file, attachments like the opponent’s roster, and coach’s notes your staff can add to.', None),
             ('Share it with the staff', 'In Team files, the whole staff sees the board and adds their notes.', None)],
      qs=['What is the Game week board?', 'How do several coaches work on the same file?'])

guide(slug='staff-and-sharing', group='Team', title='Your staff and sending plays', time='4 min',
      lede='Add your coaches, decide what each one can do, and send plays to any coach on or off your staff.',
      steps=[('Add your staff', 'Account > Your staff. Invite a coach by email and pick what he can do: own plays only, view your plays, or view and make sheets.', None),
             ('Work together in Team files', 'Team files are shared files the coaches you pick can edit. A card someone has open is locked until they’re done.', None),
             ('Send plays to a coach', 'Send to a coach is on a file in the Library, after Select, in the Export menu, in the Play sheet editor and in the Playbook. The Coaches button holds it all in one place.', None)],
      qs=['How do I let my staff see my plays?', 'How do several coaches work on the same file?', 'What is the difference between adding a coach and sharing a link?', 'How do I send plays to another coach?', 'How do I share my playbook with my staff?'])

guide(slug='library-and-files', group='Organize', title='Your library, files and folders', time='3 min',
      lede='Files hold your cards, folders hold your files, and one search finds any play.',
      steps=[('Find the Library', 'The Library panel on the right lists your files and the plays in the open file. Search finds plays in every file.', 'library-1'),
             ('Organize into folders', 'Select next to Files, tick the files, then Move to folder. Or drag a file onto a folder.', None),
             ('Make the preset Library yours', 'Open the Library from the left bar to see every formation, front, concept and coverage. Rename any of them with the pencil, make your own folders, and remove presets you never use. Removed presets at the bottom brings them back.', None),
             ('Copy plays between files', 'Drag a play onto a file (or a folder) in the Library to copy it there, or Select the plays and use Copy or Move.', None),
             ('Back it up', 'Account > Download backup saves your whole library as one file. Everything also saves and syncs on its own.', None)],
      qs=['How do I put files in a folder?', 'How do I organize the Library into my own folders?', 'Which formations are built in?', 'How do I search my plays?', 'How do I copy or move a card to another file?',
          'Does my work save? Can I use it on other devices?', 'How do I back up, restore or take all my files with me?',
          'How do I use it on my iPad like an app?'])

GROUPS = ['Draw', 'Organize', 'Create', 'Practice', 'Team']

CSS = BASE_CSS + """
.gwrap{max-width:860px;margin:0 auto}
.crumb{font:600 11px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;padding-top:34px}
.crumb a{color:#a8a59f;text-decoration:none}.crumb a:hover{color:#fff}
.ghead{padding:18px 0 26px}.ghead h1{text-align:left;margin:0 0 12px;font-size:clamp(32px,4.6vw,48px)}
.ghead .lede{text-align:left;margin:0 0 10px}
.meta{font:12px 'JetBrains Mono',monospace;color:#8d8a84}
.video{position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.1);margin:6px 0 34px;background:#000}
.video iframe,.video video{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}
.video:has(video){aspect-ratio:1280/900}
ol.gsteps{list-style:none;counter-reset:s;margin:0;padding:0}
ol.gsteps>li{counter-increment:s;position:relative;padding:0 0 34px 52px}
ol.gsteps>li:before{content:counter(s);position:absolute;left:0;top:0;width:34px;height:34px;border-radius:50%;background:#8b5cf6;color:#fff;display:flex;align-items:center;justify-content:center;font:700 14px 'JetBrains Mono',monospace}
ol.gsteps h2{font-size:22px;margin:4px 0 8px}
ol.gsteps p{color:#cfccc5;font-size:17px;max-width:720px}
ol.gsteps figure{margin:16px 0 0}
ol.gsteps img{display:block;max-width:100%;height:auto;border-radius:10px;border:1px solid rgba(255,255,255,.1);box-shadow:0 18px 44px rgba(0,0,0,.45)}
.gfaq{padding:40px 0;border-top:1px solid rgba(255,255,255,.07)}
.gfaq h2{font-size:26px}
.gfaq details div{margin-top:10px;color:#c7c4bd}
.gfaq details div ol,.gfaq details div ul{margin:6px 0 0 20px}
.gnext{display:flex;justify-content:space-between;gap:12px;padding:30px 0 10px;border-top:1px solid rgba(255,255,255,.07);flex-wrap:wrap}
.gnext a{font:600 13px 'JetBrains Mono',monospace;text-decoration:none;color:#e9e7e2;border:1px solid rgba(255,255,255,.14);border-radius:8px;padding:12px 16px}
.gnext a:hover{background:rgba(255,255,255,.05)}
.ggrp{font:700 11px 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#a98bfa;margin:40px 0 14px}
.gcards{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.gcard{display:flex;flex-direction:column;background:#1e1e1c;border:1px solid rgba(255,255,255,.08);border-radius:12px;overflow:hidden;text-decoration:none;color:inherit}
.gcard:hover{border-color:rgba(139,92,246,.6)}
.gcard .th{aspect-ratio:16/10;background:#121211 top center/cover no-repeat;border-bottom:1px solid rgba(255,255,255,.06)}
.gcard .tx{padding:16px 18px 18px}
.gcard h3{font-size:18px;margin-bottom:6px}
.gcard p{color:#bdbab3;font-size:14px}
.gcard .mt{font:11px 'JetBrains Mono',monospace;color:#8d8a84;margin-top:10px}
.vtag{display:inline-block;margin-left:6px;font:700 10px 'JetBrains Mono',monospace;letter-spacing:.08em;color:#fff;background:#8b5cf6;border-radius:4px;padding:2px 6px;vertical-align:2px}
@media(max-width:820px){.gcards{grid-template-columns:1fr}ol.gsteps>li{padding-left:46px}}
"""


def e(s): return html.escape(s, quote=True)


def pic(name, alt):
    if not name: return ''
    base = name if name.startswith('/') else f'/guides/img/{name}'
    src = os.path.join(ROOT, base.lstrip('/') + '.jpg') if name.startswith('/') else os.path.join(ROOT, 'public', base.lstrip('/') + '.jpg')
    wh = ''
    try:
        from PIL import Image
        w, h = Image.open(src).size; wh = f' width="{w}" height="{h}"'
    except Exception:
        pass
    return f'<figure><picture><source srcset="{base}.webp" type="image/webp"/><img src="{base}.jpg"{wh} alt="{e(alt)}" loading="lazy"/></picture></figure>'


def head(title, desc, url, extra=''):
    return f'''<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}"/>
<link rel="canonical" href="{url}"/>
<meta name="robots" content="index,follow,max-image-preview:large"/>
<meta property="og:type" content="article"/><meta property="og:site_name" content="Juice Box Football"/>
<meta property="og:title" content="{e(title)}"/><meta property="og:description" content="{e(desc)}"/>
<meta property="og:url" content="{url}"/><meta property="og:image" content="{SITE}/og-image.png"/>
<meta name="twitter:card" content="summary_large_image"/>
<link rel="icon" type="image/svg+xml" href="/jb-icon.svg"/><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"/>
<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap"/>
<style>{CSS}</style>
{analytics()}
{extra}</head><body>
<nav><div class="nav"><a class="brand" href="/"><img src="/jb-icon.svg" alt="" width="34" height="34"/>Juice Box</a>
<div class="links"><a href="/scout-cards/">Scout Cards</a><a href="/play-sheets/">Play Sheets</a><a href="/playbook/">Playbook</a><a href="/guides/" class="on">Guides</a><a href="/templates/">Free Templates</a></div>
<a class="btn pri cta" href="/?signup">Start Free Trial</a></div></nav>
<main>'''


FOOT = '''<div class="final"><h2>Try it on your own plays.</h2><p class="lede">Every feature free for 7 days.</p>
<div class="btns"><a class="btn pri" href="/?signup">Start 7-Day Free Trial<small>No card needed</small></a></div></div>
</main>
<footer><a href="/">Home</a><a href="/guides/">Guides</a><a href="/scout-cards/">Scout Cards</a><a href="/play-sheets/">Play Sheets</a><a href="/playbook/">Playbook</a><a href="/templates/">Free Templates</a><a href="/resources/">Free Library</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><br/><br/>&copy; 2026 Juice Box Football</footer>
</body></html>
'''


def first_img(g):
    for s in g['steps']:
        if s[2]: return (s[2] if s[2].startswith('/') else '/guides/img/' + s[2]) + '.jpg'
    return '/hero-app.jpg'


def render_guide(g, qa, i):
    url = f'{SITE}/guides/{g["slug"]}/'
    desc = g['lede']
    steps_ld = {'@context': 'https://schema.org', '@type': 'HowTo', 'name': g['title'], 'description': desc,
                'totalTime': 'PT' + g['time'].split()[0] + 'M',
                'step': [{'@type': 'HowToStep', 'position': n + 1, 'name': t, 'text': d} for n, (t, d, _) in enumerate(g['steps'])]}
    vid = VIDEO.get(g['slug'], '')
    local = vid.startswith('/')
    if vid and local:
        steps_ld['video'] = {'@type': 'VideoObject', 'name': g['title'], 'description': desc, 'contentUrl': SITE + vid,
                             'thumbnailUrl': SITE + vid.rsplit('.', 1)[0] + '.jpg', 'uploadDate': '2026-12-17'}
    elif vid:
        steps_ld['video'] = {'@type': 'VideoObject', 'name': g['title'], 'description': desc, 'embedUrl': f'https://www.youtube.com/embed/{vid}',
                             'thumbnailUrl': f'https://i.ytimg.com/vi/{vid}/hqdefault.jpg', 'uploadDate': '2026-12-17'}
    crumbs = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Juice Box Football', 'item': SITE + '/'},
        {'@type': 'ListItem', 'position': 2, 'name': 'Guides', 'item': SITE + '/guides/'},
        {'@type': 'ListItem', 'position': 3, 'name': g['title'], 'item': url}]}
    out = [head(g['title'] + ' | Juice Box Football Guides', desc, url,
                f'<script type="application/ld+json">{json.dumps(steps_ld)}</script>\n<script type="application/ld+json">{json.dumps(crumbs)}</script>\n')]
    out.append(f'<div class="gwrap"><div class="crumb"><a href="/guides/">Guides</a> &middot; <a href="/guides/#{g["group"].lower()}">{e(g["group"])}</a></div>')
    out.append(f'<header class="ghead"><h1>{e(g["title"])}</h1><p class="lede">{e(g["lede"])}</p><div class="meta">{len(g["steps"])} steps &middot; about {e(g["time"])}</div></header>')
    if vid and local:
        out.append(f'<div class="video"><video controls playsinline preload="metadata" poster="{e(vid.rsplit(".", 1)[0])}.jpg" aria-label="{e(g["title"])} video"><source src="{e(vid)}" type="video/mp4"/></video></div>')
    elif vid:
        out.append(f'<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/{e(vid)}?rel=0" title="{e(g["title"])} video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>')
    lis = ''.join(f'<li><h2>{e(t)}</h2><p>{e(d)}</p>{pic(im, t)}</li>' for t, d, im in g['steps'])
    out.append(f'<ol class="gsteps">{lis}</ol>')
    qs = [(q, qa[q]) for q in g['qs'] if q in qa]
    missing = [q for q in g['qs'] if q not in qa]
    if missing: raise SystemExit(f'guide {g["slug"]}: Help has no question {missing!r}')
    if qs:
        fq = ''.join(f'<details><summary>{e(q)}</summary><div>{a}</div></details>' for q, a in qs)
        out.append(f'<section class="gfaq"><h2>Questions</h2>{fq}</section>')
    prv = GUIDES[i - 1] if i > 0 else None
    nxt = GUIDES[i + 1] if i + 1 < len(GUIDES) else None
    out.append('<div class="gnext">' + (f'<a href="/guides/{prv["slug"]}/">&larr; {e(prv["title"])}</a>' if prv else '<span></span>') +
               (f'<a href="/guides/{nxt["slug"]}/">{e(nxt["title"])} &rarr;</a>' if nxt else '<a href="/guides/">All guides</a>') + '</div></div>')
    out.append(FOOT)
    return '\n'.join(out)


def render_index():
    url = f'{SITE}/guides/'
    out = [head('How to use Juice Box Football: Step-by-Step Guides', 'Short step-by-step guides for every part of Juice Box Football: scout cards, routes and blocking, the Playbook, play sheets, install sheets, call sheets, teaching cards, practice and game week.', url)]
    out.append('<header class="hero"><div class="eyebrow">Guides</div><h1>Learn Juice Box, one job at a time.</h1><p class="lede">Short guides for every part of the app, with the screen you’ll see at each step.</p></header>')
    for grp in GROUPS:
        cards = ''
        for g in [x for x in GUIDES if x['group'] == grp]:
            vt = '<span class="vtag">VIDEO</span>' if VIDEO.get(g['slug']) else ''
            cards += (f'<a class="gcard" href="/guides/{g["slug"]}/"><div class="th" style="background-image:url({first_img(g)})"></div>'
                      f'<div class="tx"><h3>{e(g["title"])}{vt}</h3><p>{e(g["lede"])}</p><div class="mt">{len(g["steps"])} steps &middot; {e(g["time"])}</div></div></a>')
        out.append(f'<div class="ggrp" id="{grp.lower()}">{grp}</div><div class="gcards">{cards}</div>')
    out.append('<section class="prose" style="margin-top:50px"><h2>Still stuck?</h2><p>Open Help (the ? in the top bar of the app) to search every question, or use Send a message there. It comes straight to the coach who built Juice Box.</p></section>')
    out.append(FOOT)
    return '\n'.join(out)


def main():
    qa = help_qa()
    d = os.path.join(ROOT, 'public', 'guides'); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w').write(render_index())
    for i, g in enumerate(GUIDES):
        gd = os.path.join(d, g['slug']); os.makedirs(gd, exist_ok=True)
        open(os.path.join(gd, 'index.html'), 'w').write(render_guide(g, qa, i))
    print('wrote guides:', len(GUIDES))


if __name__ == '__main__':
    main()
