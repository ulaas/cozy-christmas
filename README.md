# Cozy Christmas

A Christmas theme for Claude Code: a fireside living room that follows what the session is doing. In the desktop app it is a 3D room behind the chat, with warm colours and a hearth soundscape. In the terminal it is a pixel-art room.

You see the room through the eyes of someone in it, and they move between four places:

| The session is | Where you are | What changes |
| --- | --- | --- |
| idle (nothing running, nothing asked of you) | on the sofa, by the fire and the tree | |
| working, or waiting on work it sent to the background (tests, subagents, workflows) | at the desk | the monitor runs green code rain, the fire builds up |
| waiting on you (a permission prompt, or a turn that ends on a question) | at the desk | the code turns amber, the tree's star glows |
| thinking (at once when a turn opens with it; from the desk, after 30 seconds of it) | at the whiteboard | |
| in plan mode | at the whiteboard | the mantel candles are lit |
| running a build, lint or type check | at the workbench | the lamp is on, a 3D printer prints a little tree |

When several apply, plan mode comes first, then a build, then thinking, then work.

A build is a shell command (Claude's or a subagent's) that runs a build script (`build*.ps1`, `.sh`, `.bat`, `.cmd`, `.py`, Unreal's `RunUAT`) or a common build tool: `cargo build/test/check`, `npm/pnpm/yarn/bun run build`, `tsc`, `vite build`, `webpack`, `cmake --build`, `make`, `ninja`, `msbuild`, `dotnet build`, `go build`, `mvn package`, `gradle build`, `bazel build`, `docker build`, `flutter build`, Godot `--export`, Unity `-batchmode` builds and others; and linters and type checkers: `eslint`, `npm run lint/check/typecheck`, `svelte-check`, `vue-tsc`, `cargo clippy`, `ruff check`, `mypy`, `pyright`, `go vet`, `golangci-lint`, `clang-tidy`, `prettier --check` and more. A build sent to the background keeps you at the bench until its task finishes, even after Claude's turn has ended.

## In the desktop app

The 3D room plays behind the chat: you sit on the sofa, and walk to the desk, the whiteboard and the workbench. Its edges are antialiased. The app's colours turn to gingerbread and cream by day and a firelit room by night, and the message rows are styled to match.

The 3D room needs a fast GPU. On weaker GPUs, on mobile and with Reduce Motion on, a flat drawing of the room shows instead.

### Sound

With the theme's sound on in the desktop app, you hear the fire crackling, louder and softer, a loud crack about every 4 seconds (and with the fire alone, a louder one still about every 10), and the low breath of the flames. `/cozy music` adds an original lo-fi jazz loop by the fire (electric piano, a pulsing bass, a shaker, a drifting lick) and switches it off again; the choice is remembered across sessions. The app synthesises all of it, so there is no recording or licence involved.

## In the terminal

A terminal draws no theme: no colours, no backdrop, no sound. So the room is drawn there in cells, as pixel art, and it moves: the fire flickers, the lights twinkle, the code rains down the monitor, the printer prints its tree, the cat on the sofa breathes.

- **Fullscreen layout** (the default): the room is behind the conversation. String lights run along the top of the window, and the fireplace, the place you are at and the tree stand in the lower right corner. The conversation always draws over it, so the room shows where the window is empty. It is sized to the window: a narrow one drops the middle piece, then the fireplace, and a very small one shows nothing.
- **Main screen** (`CLAUDE_CODE_NO_FLICKER=0`, or inside tmux): a smaller room sits in the band above the prompt, with a line saying where you are. Collapse it with `[-]` or ctrl+x ctrl+a.
- The spinner's word says where you are: "Typing at the desk", "Thinking at the whiteboard", "Tinkering at the workbench".

`/cozy scene` hides the terminal room and brings it back; the choice is remembered. The room is not drawn under reduced motion or a screen reader, and it needs a terminal with 24-bit colour.

## Commands

| Command | What it does |
| --- | --- |
| `/cozy sofa`, `desk`, `wait`, `bench`, `think`, `board` | holds one view, whatever the session does |
| `/cozy tour` | walks through all of them in about 70 seconds |
| `/cozy live` | hands the room back to the session |
| `/cozy music` (`on`, `off`) | the lo-fi jazz by the fire, in the desktop app |
| `/cozy scene` (`on`, `off`) | the pixel-art room, in the terminal |
| `/cozy version` | the version that is running |
| `/cozy whatsnew` (`all`) | what changed in this version, or in every one |

## Installing it

At the prompt of a terminal session:

```
/plugin install cozy-christmas --marketplace ulaas/cozy-christmas
```

Answer `y` to add the marketplace, then pick a scope. From a shell, the same is `claude plugin install cozy-christmas --marketplace ulaas/cozy-christmas`.

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `ulaas/cozy-christmas`, then add the **cozy-christmas** plugin from it.

New sessions start in the room.

### From a folder

Clone or unzip the repository somewhere you keep it, then give its full path in place of `ulaas/cozy-christmas` above. Or, without installing, start a session with `claude --plugin-dir <path to cozy-christmas>`, or load the folder in every session by adding to `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "<path to cozy-christmas>" } }
```

## Working on it

| File | What it holds |
| --- | --- |
| `hooks/register.tsx` | the mod: the theme (colours, flat drawing, sound, message rows), what the session is doing, the `/cozy` command |
| `hooks/room.ts` | the desktop's 3D room, a shader |
| `hooks/terminal.tsx` | where the terminal's room is placed, and its repainting |
| `hooks/pixels.ts` | the terminal's pixel art: plain arithmetic, no engine in it |
| `hooks/make-colors.js` | the design system's colour maker, copied from Claude Code as it is |
| `tests/room.test.tsx` | the tests |

```
claude plugin validate .     # the manifest, the hooks and the shader, as the engine reads them
claude plugin test .         # the tests
claude --plugin-dir .        # a session with the folder loaded; saving a file reloads it
```

### Releasing a version

1. Raise `version` in `.claude-plugin/plugin.json` (the last number for a fix, the middle one for something new).
2. Add a section for it at the top of `CHANGELOG.md`, under a `## <version> (<date>)` heading. `/cozy version` and `/cozy whatsnew` read these two files, so there is nothing else to keep in step.
3. Run `claude plugin validate .` and `claude plugin test .`, then commit and tag the commit `v<version>`.

## Credits

Cozy Christmas was created by **Dominik Juršić** ([Dominik2507](https://github.com/Dominik2507) on GitHub): the 3D room, the flat drawing, the colours, the soundscape and the way the room follows the session are his work.

This repository is maintained by [ulaas](https://github.com/ulaas). It adds the terminal's pixel-art room, the antialiasing of the desktop room, and the `version`, `whatsnew` and `scene` commands; `CHANGELOG.md` says which release brought what.