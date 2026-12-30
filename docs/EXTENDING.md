# Adding a game genre, a technology or a style

## A game player

Implement `GameAdapter` (`src/game/agent.ts`) in `src/game/adapters/` and list it in `index.ts`. The agent runs the loop, the pace of each mode, timing, retries and result screens. You supply:

| Method | Job |
|---|---|
| `perceive(ctx, prev)` | Turn the screen into a state. Return `null` if the board is not visible |
| `plan(state, ctx)` | Moves to make before looking again, best first, each with an `impact` from 0 to 1. Moves planned together must not depend on each other |
| `learn(before, move, after, ctx)` | Did it work? Remember what you learnt in `ctx.memory` |

Helpers: `readBoard` (grid and stable piece ids), `readLetters` and `readText` (local OCR), `cellCenter`, `jittered`. Keep the rules of the game in `src/game/solvers.ts`, free of pixels, so they can be unit tested. `match3.ts` is the shortest complete example.

Then add a keyword to `GENRES` in `src/analyze/analyzer.ts`, a few lines to `src/director/copy.ts`, and a demo game with a test in `tests/device` that checks the player against the game's own log. Set `validated: true` only after that test passes.

## A technology

Add an entry to `TECHS` in `src/analyze/tech.ts`: how to recognise it, how to build a debug APK, and a case in `tests/unit/analyzer.test.ts`.

## A style

Add an entry to `STYLES` in `src/director/styles.ts`. New backgrounds and text effects go in `remotion/`.
