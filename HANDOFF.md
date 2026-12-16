# HANDOFF: Raven Karaoke
Read README.md for setup and use.

## Decisions Mat made (Dec 14, 2026)
- Students request from their own devices. Personal phones are locked up all day under SCCPSS policy, so this means school iPads/Chromebooks.
- Approved list plus write-ins that he approves. 2-minute limit per act.
- Runs on his school MacBook (signed in to YouTube Premium) on the viewboard in J1, the band room.

- Christmas songs are fine for this event (the non-Christmas rule is for his winter concert).

## Claude's defaults he can change
- Songbook sign-ups join the line by themselves unless the name trips the word list; "I approve every sign-up" is a setting.
- First-time singers go ahead of repeat singers. Each song once per group (setting).
- "Rolling in the Deep", "Humble and Kind" and "Mean" were left out for lyrics.

## Podium iPad (Dec 16, 2026)
- Mat asked for it so singers on the podium, with their backs to the viewboard, can see the words. podium.html on his teacher iPad plays the same video muted.
- The host publishes `@p<state><videoId>.<base36>` (w = load and wait, p = playing with clock time of 0:00, s = paused at tenths of a second, n = nothing) and `@n<next group code>` inside the `hide` list, so Code.gs did not change. Both devices trust their own clocks, so the iPad needs automatic time.
- podium.js corrects small drift with playback speed, big drift with a seek, and loads the next song ahead of time so any ad is over before the singer starts.

## Sounds (Dec 15, 2026)
- sounds/menu.mp3 and sounds/applause.mp3 are Mat's files, trimmed and leveled to about -14 LUFS (YouTube's level) with peaks under -1 dB. The menu sound plays at 60%.
- Menu sound is on the host page and big screen only. Student devices are silent on purpose: a room of iPads would click over the singer.

## Live setup (Dec 15, 2026)
- Sheet "Raven Karaoke Data" and its bound script "Raven Karaoke Backend" are on Mat's personal Gmail. Deployment "Raven Karaoke v1": Execute as Me, Anyone. URL is in config.js.
- The script only has access to that one Sheet (@OnlyCurrentDoc). Host key: Sheet menu Raven Karaoke > Show host key. Never put it in the repo.

## How it works
- One host page at a time per browser: a new one broadcasts `host` and older ones go to sleep. Two computers with the host key can still fight over the line; run it from one.
- host.js owns the line (localStorage `rk_host`, options in `rk_opts`). stage.js only shows and plays; they talk over BroadcastChannel, so both must be windows of the same Chrome profile on the same computer.
- Host posts its state every ~4 s (`hostSync`) and gets new rows back. Students poll `state` every 7-15 s. Names are never sent to students.
- Transport falls back to JSONP + hidden form post when fetch to Google is blocked (from Shoutout Wall).
- The time limit follows the video's own clock, so ads and buffering don't use up time. Volume fades over the last 4 s.
- Sing King and KaraFun mostly block embedding (checked Dec 14, 2026). Every ID in songs.js was checked as embeddable on YouTube, but that does not prove it plays on the school network. Use Test every song.
- Channels named "CC Karaoke" put the lyrics in captions, so they're not used.
- Code.gs changes: edit the existing deployment to a new version, never a new deployment.

## Tested on the live site (Dec 15, 2026)
- All 152 songs and their backups play in the real player in Chrome on Mat's home MacBook, and a full act ran on the big screen (muted). Stalls happen when many videos load in a row; they are not dead videos.

- On his school MacBook (Dec 15, 2026): all 152 songs play, and the page reaches the sign-up script directly.

## Not tested yet
- A real sign-up from a student iPad/Chromebook, and the ViewBoard's sound.
- Mat hasn't reviewed the songbook.
