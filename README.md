# Raven Karaoke
Karaoke station app. Students sign up on school devices, the big screen plays the song, the host runs the line.

- `index.html` student sign-up   - `host.html` teacher's controls   - `stage.html` big screen (opened from the host page)

## One-time setup (about 5 minutes)
1. Make a new Google Sheet on the same personal Gmail that holds Shoutout Wall. Name it "Raven Karaoke Data".
2. Extensions > Apps Script. Replace everything in Code.gs with `apps-script/Code.gs`. Save.
3. Choose `setup` in the function menu and press Run. Approve the permissions. Reload the Sheet, then use Raven Karaoke > Show host key.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Deploy and copy the URL ending in /exec.
5. Put that URL in `config.js` and push.
6. Open host.html, paste the host key under Settings, press Save.

## Podium iPad
Host page > Podium iPad > Show setup code. Scan it with the iPad, press Start, stand it on the podium. It follows each new group by itself.
Plug it in (Low Power Mode stops videos from starting) and leave Date & Time on Set Automatically. If the words look early or late, tap the screen and use Words sooner / Words later.

## At school, before the event
1. Sign in to YouTube in the same Chrome you'll use.
2. On the Mac, use the board as an extended display (System Settings > Displays), not mirrored.
3. Open host.html and press Test every song. Let it finish.
4. Sign up once from a student iPad or Chromebook on student Wi-Fi.
5. Press Open big screen, drag that window to the board, press Go full screen. Run one song and check the sound.

## Between groups
Press Start a new group. The line empties and the code changes, so the last group can't keep signing up.

## If something breaks
- Student sign-up down: add singers yourself on the host page. It works without the Sheet.
- A video won't play: Use the other video, or Play on YouTube instead.
- The teacher needs everything gone right now: Stop now.

Tests: `node tests/backend.test.js` and `python3 tests/e2e.py`. Before each commit: `python3 tools/version.py`.
