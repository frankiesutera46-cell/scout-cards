# Test and video tools

Not part of the site. Browser tests and the guide-video recorder, run against a local build in headless Chromium.
Every test uses the demo (`?demo`) and made-up plays; nothing touches Supabase or real accounts (those requests are blocked).

Set up once per workspace: `bash tools/setup.sh` (rebuild + re-run it after changing app code, so `/tmp/pdist` is fresh).

## Tests
Each prints `PASS`/`FAIL` lines. Most take a port as the 2nd argument to avoid clashes, e.g.
`python3 tools/test_edtaps.py x 8931`. `test_playbook.py` takes the site folder: `python3 tools/test_playbook.py dist`.

| File | Checks |
|---|---|
| test_routestyle, test_labels | shared harness (local server, fonts, demo start) |
| dump_cards, dump_screen | snapshot every drawing / screen to JSON; diff against a snapshot from `main` to prove nothing moved |
| test_route* , test_scheme* , test_edtaps | route editor and blocking schemes |
| test_installlayout, test_installview | install sheets |
| test_dragcopy, test_cardview | library drag-and-copy, per-card offense/defense view |
| test_scrfile, test_script, test_week, test_practice, test_pracbig | practice scripts, game week, practice mode |
| test_csreadable | call sheet text size |
| test_playbook, test_pbmerge | playbook and Merge terms |
| test_savelight | lighter cloud saves (rounding, save delay) |
| test_helpsearch, test_whatsnew | help search, What's new |
| test_formations | built-in formations: 11 players, 7 on the line, Rt/Lt twins, personnel groups, Library dialog |
| test_typecall | Type a call: names matched to saved and built-in pieces, Lt/Rt flips, the preview, Enter adds one card, already-drawn calls copied |
| test_routestart | route lines start on the edge of the marker (oval, circle, square) at every angle |
| test_libfolders | Library: collapsible sections, custom folders (make, move, rename, reorder, remove) on every tab |
| test_align | defense auto-alignment to the new formations (corners, safeties, overhangs, nickel, no stacking); original 9 sets unchanged vs a build of main |
| test_runplay | Run the play: players follow their lines, motion before the snap, same speed, the card and the editor field unchanged |
| test_tendencies | Tendencies: snaps counted at import and kept with the file, formation run/pass split and top 3 plays, plays by count, cards as pictures, print |
| test_pbimport, make_import_fixtures | Import your playbook: made-up PDFs and a picture become cards; tracing a page; nothing uploaded |
| test_offline | offline: opens with no signal, keeps changes, sends them back, conflict copies, service worker |

## Guide videos
`python3 tools/guide_video.py <guide-slug> ...` records from the demo into `/home/claude/gv/<slug>.mp4`
(steps live in `guide_video_scripts.py`). Copy the result to `public/guides/video/`, then run `python3 scripts/guides.py`.
`python3 tools/gv_sheet.py <video> 8 out.jpg` makes a contact sheet to check a video without watching it.
To use your own recording instead, put its YouTube id in `VIDEO` in `scripts/guides.py`.
