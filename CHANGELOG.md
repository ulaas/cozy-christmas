# Changelog

What changed in each release of Cozy Christmas, newest first. `/cozy whatsnew` shows the newest section in a session, `/cozy whatsnew all` every one, and `/cozy version` the version that is running.

The version is the one in `.claude-plugin/plugin.json`. It follows semantic versioning: the last number for a fix, the middle one for something new, the first once a release changes how the mod is used.

## 0.4.0 (2026-12-03)

- **The room in the terminal.** A terminal draws no theme, so the room is now drawn there as pixel art. In the fullscreen layout it sits behind the conversation: string lights along the top, and the fireplace, the place you are at and the tree in the lower right corner. On the main screen a smaller room sits above the prompt, with a line saying where you are.
- The terminal room follows the session as the desktop's does: the sofa while idle, the desk with green code rain while Claude works (amber while it waits on you, and the tree's star pulses), the whiteboard while it thinks or plans (the mantel candles are lit in plan mode), the workbench with its printer while a build runs. The fire builds up with the work.
- In a terminal the spinner's word says where you are: "Typing at the desk", "Thinking at the whiteboard", "Tinkering at the workbench".
- `/cozy scene` hides the terminal room or brings it back, and remembers the choice.
- `/cozy version` and `/cozy whatsnew` are new.
- **Smoother edges in the desktop room.** The 3D room is antialiased: an edge-smoothing pass removes the staircase along the edges of shapes, at no extra rays.
- Fixed: a terminal session showed "no attached desktop or mobile client draws themes yet" as a warning on the status line. Nothing was wrong, so the line now goes to the debug log.
- The mod has tests (`claude plugin test`) and an icon.

## 0.3.0 (2026-12-01)

The release this repository starts from, by Dominik Juršić ([Dominik2507](https://github.com/Dominik2507)), the original author.

- The 3D living room in the desktop app, seen through the eyes of someone in it, who walks between the sofa, the desk, the whiteboard and the workbench as the session works, waits, thinks, plans and builds.
- A flat drawing of the room where the 3D one cannot run: on mobile, under Reduce Motion, on a weak GPU.
- Warm colours for both light and dark mode, and message rows styled to match.
- A hearth soundscape, and `/cozy music` for an original lo-fi jazz loop by the fire.
- `/cozy sofa`, `desk`, `wait`, `bench`, `think`, `board`, `tour` and `live` to preview the views.
