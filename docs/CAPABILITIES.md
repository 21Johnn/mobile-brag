# What works, and how we know

Validated on 2026-12-30 on Windows 11, with an Android 14 emulator (x86_64, 1080x2340). "Tested" means an automated test or a full run did it for real.

## Tested on a device

| What | Evidence |
|---|---|
| Build, install, launch, drive and film an Android app | 4 demo projects, `tests/device` |
| Word search player | Reads the letters from pixels (compared with the game's own state), wins the level |
| Merge player | Finds the button that adds pieces, learns the evolution chain, no illegal moves |
| Match-3 player | Reaches the target score. Predicts cascades from visible pieces only |
| UI agent | Explores, repeats the path on camera, types, checks results, comes back when the app loses focus, leaves purchase and delete buttons alone |
| Touch markers | Aligned with the timestamp Android writes for each video frame |
| Surviving restarts of the adb server | Emulators get a private server. Unity restarted the shared one during development |

## Tested without a device

- Detection of 13 project types, on minimal file sets. Two real Unity projects and one real Expo project were analysed, not filmed.
- Full renders in 9:16, 16:9, 1:1 and the App Store format, with the finished files checked. 4:5 was only checked as still pictures.
- Styles: six were rendered as videos. All 14 were checked as still pictures.
- Captions: English, Portuguese (Brazil) and German were rendered. The built-in lines exist in all seven languages, but no native speaker has reviewed them.
- Narration in English with a Windows voice.
- Hand-edited storyboards, and resuming after a render was killed halfway, without filming again.

## Written but not validated

| What | Why |
|---|---|
| **iOS simulator** (simctl + idb) | Needs a Mac. Written from the documentation; expect to fix details on first use. No state bridge, and touch markers are estimated |
| Automatic builds for React Native, Expo, Flutter, MAUI, Ionic, Capacitor, Godot, Kotlin | The commands are the standard ones, but only the demos and `build.command` were run |
| macOS and Linux | `install.sh` was run only in Git Bash on Windows; the voices of those systems were not tried |
| Physical Android phones | Same code path as the emulator, but not run |
| Merge, match-3 and word search in commercial games | Boards were clean grids. Busy art, irregular boards and constant animation will need `game.rows`, `game.cols` or a tuned player |
| Finding targets by template image during a flow | The search itself is unit tested |

## Not implemented

- Players for sudoku, platformer, endless runner, cards, board, idle, strategy and trivia. They are recognised where possible, then refused with a clear message. Reflex games also need a faster loop: one look at the screen takes 0.4 to 1.2 s here.
- Audio from inside the app. `screenrecord` has no sound; scrcpy could provide it on Android 11 and later.
- Unity and Cocos builds. Use `--apk` or `build.command`.
- Remote Mac, Maestro, Appium and MobAI backends. adb covers what the pipeline needs today; `src/device/device.ts` is the interface to implement.
- External AI, voice or music providers. Nothing calls a paid service, so there are no budget settings yet.
- Automatic beat detection for your own music: give `musicBpm`.
- Neural voices. Narration uses the voices of the operating system, and languages without one are skipped with a warning.

## Real limits

- **Android** stops a recording at 3 minutes on older versions; takes are chained, with a short gap. Apps with `FLAG_SECURE` cannot be filmed. An APK with only ARM code does not install on an x86_64 AOSP emulator.
- **Emulators** may draw only 15 to 30 frames per second on a busy machine. The report measures it. A phone looks better.
- **Accented text** cannot be typed through adb.
- **App Store** previews must be filmed on Apple platforms. The Android footage is only good for checking the format.
