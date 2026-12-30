---
name: mobile-brag
description: Films and edits promo videos of mobile apps and games on its own. Analyses the project in the current folder, builds it, runs it on an Android emulator, phone or iOS simulator, uses the app or actually plays the game (merge, word search, match-3), records it, and renders finished vertical, horizontal, square or App Store preview videos with music and captions. Use for "/mobile-brag", "make a promo/trailer/ad for this app or game", "crie um vídeo promocional deste jogo", "app preview", "grave o gameplay". Not for websites (use brag) or plain screen captures of one scripted flow (use mobile-recorder).
argument-hint: "[game|app|record|edit|doctor] [--style id] [--duration s] [--platform id] [--mode id] [--language list] [--variants n] [--dry-run]"
---

# Mobile Brag

Request: $ARGUMENTS

A command-line pipeline does the mechanical work: detection, build, playing, filming, editing, rendering, checking. Your part is what it can't do: judge what is worth showing, write lines that belong to this app, look at the result, and unblock it when it gets stuck.

Command, from the user's project folder:

```
node "${CLAUDE_SKILL_DIR}/bin/mobile-brag.mjs" [command] [options]
```

`--help` lists every option. Runs take minutes: start `record` and `edit` in the background and wait for them to finish.

## Turn the request into options

Flags pass through as they are. Translate plain language: "30 segundos" is `--duration 30`; "para TikTok" is `--platform tiktok`; "textos em inglês" is `--language en`; "melhores combos" is `--mode showcase`; "três versões" is `--variants 3`; "só grave" is `record`; "sem música" is `--music none`. Defaults: 30 s, vertical, English, automatic style. If the user writes in Portuguese and names no language, use their language for the captions and say so.

## Work in this order

1. **Plan.** Run with `--dry-run`. It changes nothing. If the user asked only for a dry run, show it and stop. Fix what it reports as BLOCKED or unknown before filming. Read the README and the main screens or rules in the source, so you know what makes this app different from the others in its category.
2. **Film.** `record` with the chosen options. Games are played for real; apps are explored off camera first and then filmed.
3. **Look at the material.** Read `report.md` and `gameplay-events.json` in the run folder. If the take is poor, change something specific and record again. Don't edit around a bad take.
4. **Direct.** Run `edit` once to get a `storyboard.json`. Then improve it: write each `title` for this app, reorder, and move clips to better moments. Set `"copySource": "authored"`, or the next edit overwrites your work. Run `edit --run <folder>` again. Touch markers are recalculated from the log, so ignore `touches`.
5. **Watch it.** Make a contact sheet of the final file and read it: `ffmpeg -i final.mp4 -vf "fps=1,scale=240:-1,tile=8x4" -frames:v 1 sheet.png`. Check that each line matches what the screen shows at that moment, that nothing important is covered, and that the opening two seconds would stop a thumb. Fix and re-render.
6. **Deliver.** Give the path of each video, what it shows, and any limit from the report that matters to the user.

## Writing the lines

- 2 to 5 words. One idea for each scene. Say what the player or user gets to do, in the app's own vocabulary.
- Only claim what is on screen in that scene. No features from the roadmap, no invented numbers, ratings or awards.
- App scenes start with the raw button label ("Stats"). Always replace it ("See your week at a glance").
- Every scene can hold several languages: `"title": {"en": "...", "pt-BR": "..."}`. `narration` is optional and falls back to the title.
- Scene durations must add up to `duration`. Keep them in whole bars (`240 / bpm` seconds) so cuts stay on the beat.

## When it gets stuck

| Message | What to do |
|---|---|
| No automatic player for the genre | Film it as an app with a flow you write (`app --flow flow.json`), or write a player: `docs/EXTENDING.md` |
| The board never appeared | Use `device shot`, look at the screen, then write a `--flow` that leads to the board. Set `game.rows` and `game.cols` if the grid is unusual |
| No controls the UI agent can use | The app draws its own interface. Write a flow with `text` (read by OCR), `image` or `at` targets |
| Build failed, or no build command | Use `--apk <file>`, or `--no-build` for the newest existing build. Set `build` in `.mobile-brag.json` |
| No device | `doctor` says what is missing |
| Sign-in needed | Ask the user to sign in on the device themselves, with a test account, then record without `clearAppData` |

`device shot|ui|text|tap|drag|type|back` lets you look and act one step at a time. Coordinates are fractions of the screen. A flow is a list of steps:

```json
{"steps": [
  {"action": "tap", "target": {"text": "Skip"}, "optional": true},
  {"action": "tap", "target": {"id": "add_glass"}, "feature": "Log a glass", "expect": {"text": "1250"}},
  {"action": "scroll", "direction": "up", "feature": "Weekly history"}
]}
```

Steps with a `feature` become scenes. Prefer `id`, then `desc`, then `text`; use `at` last.

## Rules

- **The user's project is theirs.** The pipeline writes only to `mobile-brag-output/` and whatever their own build writes. Ask before changing any source, including adding a state bridge (`docs/STATE-BRIDGE.md`), and keep such code out of release builds. Suggest adding `mobile-brag-output/` to `.gitignore`; don't do it unasked.
- **Installing software, creating emulators and wiping app data** need the user's yes.
- **On a physical phone,** say what will be installed and tapped before you start. It is someone's phone.
- **Never** complete a purchase, start a trial, sign in, or send anything while filming. The agents refuse those labels; don't write a flow that goes around it. Filming a paywall is fine.
- **Privacy.** The tool itself sends nothing anywhere. Screenshots that you open do enter this conversation. If the app shows personal data, switch to demo data first.
- **App Store.** Apple only accepts footage from its own platforms. A video filmed on Android may have the right format and still be rejected: say so.
- **Be straight about limits.** `docs/CAPABILITIES.md` separates what was tested from what was only written. If a check fails or a take was imperfect, tell the user.
