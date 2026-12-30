# Mobile Brag

**English** · [Português](docs/README.pt-BR.md)

A [Claude Code](https://code.claude.com) skill that makes promo videos of mobile apps and games. It reads your project, builds it, uses the app or *actually plays the game* on a device, films it, and edits the result into finished videos with music and captions.

![Four videos made by the skill from the demo projects in this repository](docs/media/demo.gif)

*Every frame above was filmed and edited by the skill, using the demo projects in [`examples/`](examples). The captions of the app on the right were rewritten by hand in its storyboard.*

> **Beta (v0.1), Android first.** Tested on Windows 11 with an Android 14 emulator. iOS, macOS, Linux and physical phones have code but have not been validated. See [what works and how we know](docs/CAPABILITIES.md).

## What it does

- **Plays games by looking at the screen:** merge, word search and match-3. Other genres can be filmed with a scripted flow.
- **Explores apps on its own,** then repeats the path on camera. It refuses buttons that buy, subscribe, sign in or delete.
- **Edits like a trailer:** 14 styles, cuts on the beat, touch markers, original synthesised music.
- **Exports** vertical, horizontal, square, 4:5 and App Store preview formats, with captions in 7 languages from one recording.
- **Runs locally.** The tool uploads nothing and needs no paid API. Screenshots that Claude opens to check its work do become part of your Claude conversation.

## Requirements

| | Windows | macOS | Linux |
|---|---|---|---|
| Node.js 20+ | `winget install OpenJS.NodeJS.LTS` | `brew install node` | [nodejs.org](https://nodejs.org) |
| FFmpeg | `winget install Gyan.FFmpeg` | `brew install ffmpeg` | your distribution's `ffmpeg` |
| adb | `winget install Google.PlatformTools` | `brew install --cask android-platform-tools` | `android-sdk-platform-tools` |

You also need:

- [Claude Code](https://code.claude.com).
- An Android emulator (Android Studio → Device Manager → Create) or a phone with USB debugging on.
- Whatever your project needs to build, or a ready APK.
- For iOS (not validated): a Mac with Xcode and [idb](https://fbidb.io).

## Install

```
git clone https://github.com/21Johnn/mobile-brag.git
cd mobile-brag
```

Then, on Windows:

```
powershell -ExecutionPolicy Bypass -File install.ps1
```

On macOS or Linux:

```
bash install.sh
```

The installer copies the skill to `~/.claude/skills/mobile-brag`, installs about 330 MB of packages there, and prints a diagnosis that says what is missing. This takes a few minutes; let it finish. It needs no admin rights. If `/mobile-brag` is not in the menu afterwards, restart Claude Code.

**Update:** `git pull`, then run the installer again. **Remove:** run it with `--uninstall`.

## Use

Open Claude Code **in your app's folder** and type:

```
/mobile-brag --dry-run
```

This shows the plan and changes nothing. When it looks right:

```
/mobile-brag
```

Say what you want in your own words, or use options:

```
/mobile-brag Make a 15 second video of the best combos, for TikTok
/mobile-brag game --mode showcase --duration 30
/mobile-brag --style cinematic --platform tiktok --language pt-BR,en
/mobile-brag --variants 3
/mobile-brag --apk path/to/app.apk
```

| Option | Values |
|---|---|
| `--duration` | seconds, 30 by default |
| `--platform` | `tiktok` `reels` `shorts` `youtube` `feed` `square` `meta-ads` `google-ads` `app-store` `google-play` `all` |
| `--style` | `auto` `apple-minimalist` `cinematic` `modern-saas` `casual-game` `hypercasual-game` `satisfying-gameplay` `premium-luxury` `neon-gaming` `tiktok-viral` `ugc` `clean-demo` `tutorial` `gameplay-only` `app-store-preview` |
| `--mode` (games) | `auto` `human` `expert` `showcase` `tutorial` `cinematic` |
| `--language` | `en` `pt-BR` `pt-PT` `es` `fr` `de` `it`, separated by commas |
| `--music` | `auto`, `none`, or your own file (add `--music-bpm`) |

`node bin/mobile-brag.mjs --help` lists the rest. The command also works without Claude, but then the captions are generic templates.

### Try it on a demo first

With an emulator running, and the Android SDK build tools and a JDK installed:

```
node bin/mobile-brag.mjs --project examples/word-search --duration 15
```

Run `npm ci` in the cloned folder before that.

## Result

```
mobile-brag-output/<app>/<run>/
  final/             the videos
  report.md          what was filmed, what was picked and why, problems
  storyboard.json    edit this, then: mobile-brag edit --run <folder>
  raw-recordings/    untouched takes
```

Each stage is a checkpoint: if rendering fails, `--resume` continues without filming again. Add `mobile-brag-output/` to your `.gitignore`.

## Settings

`~/.mobile-brag/config.json` applies to every project, `.mobile-brag.json` in a project overrides it, and options override both. All keys are in [`schemas/config.schema.json`](schemas/config.schema.json).

```json
{
  "appId": "com.example.game",
  "build": { "command": "./gradlew assembleDebug", "artifact": "app/build/outputs/apk/debug/app-debug.apk" },
  "avoid": ["Leaderboard"],
  "game": { "genre": "merge", "rows": 6, "cols": 5 }
}
```

## Common problems

| Problem | Fix |
|---|---|
| Something is missing | `node bin/mobile-brag.mjs doctor` |
| Unity or Cocos project | Automatic builds are not supported. Pass `--apk`, or set `build.command` |
| The board is not found | Set `game.genre`, `game.rows` and `game.cols` |
| Choppy motion | The emulator is short of CPU. Close heavy programs or use a phone |
| App Store preview rejected | Apple only accepts footage from its own platforms, not Android footage |

## Contributing

Reports from macOS, Linux, iOS and physical phones are especially useful. [EXTENDING.md](docs/EXTENDING.md) shows how to add a game genre, technology or style, and [STATE-BRIDGE.md](docs/STATE-BRIDGE.md) covers optional debug hooks.

`npm test` needs only the packages. `npm run test:render` also needs FFmpeg. `npm run test:device` plays the demo games on a running emulator.

## Licence and credits

[MIT](LICENSE). The music and effects are synthesised by this project. Fonts are under the SIL Open Font License.

**Remotion**, which renders the videos, has its own licence: free for individuals and companies of up to 3 people, paid for larger companies. [Check the terms](https://remotion.dev/license).

Inspired by the Brag skill for websites. This is an independent project, not affiliated with it, nor with Anthropic or Remotion.
