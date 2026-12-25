# crushnote.exe ♡

A cute, local-first note app in a dark retro-terminal style — vivid magenta & purple,
little animated blob mascots on every card, zero dependencies.

![stack](https://img.shields.io/badge/stack-plain%20HTML%2FCSS%2FJS-ff3fd8) *(badge is decorative; the app itself loads nothing from the network)*

## Run it

No install, no build step. Either:

**Option A — just open the file**

```sh
open index.html        # macOS
# or double-click index.html in your file manager
```

**Option B — tiny local server (recommended)**

```sh
cd /Users/kat/Documents/Skydive/note-app
python3 -m http.server 8000
```

Then visit <http://localhost:8000>. Any static server works (`npx serve`, etc.) —
nothing is deployed anywhere; it only ever runs on your machine.

> Note: some browsers restrict `localStorage` on `file://` URLs. If notes don't
> persist when opening the file directly, use Option B.

## Features

- **Create / edit / delete notes** — click any little card to open the editor window.
- **Autosave** — edits save to `localStorage` ~450ms after you stop typing; explicit
  save via the button or `⌘/Ctrl + Enter`.
- **Pin notes** to float them to the top; four color vibes per note.
- **Search** across titles and bodies.
- **Delete with undo** — a toast offers a brief undo window.
- **Cross-tab sync** via the `storage` event.
- **Cute & animated** — blinking mascot blobs, waving arms, springy card hovers,
  staggered card entrances, floating stickers, CRT scanlines. All motion respects
  `prefers-reduced-motion`.
- **Keyboard**: `N` new note · `/` search · `Esc` close · `Tab` is focus-trapped in dialogs.
- **Local-first**: data lives only in this browser under the key `crushnote.notes.v1`.
  No network requests, no accounts, no tracking. First run seeds three welcome notes.

## Files

| File | Purpose |
|---|---|
| `index.html` | markup, templates, dialogs |
| `styles.css` | the whole retro-terminal look + animations |
| `app.js` | state, localStorage persistence, CRUD, shortcuts |
| `favicon.svg` | heart-blob icon |
| `tests/smoke.test.py` | dependency-free smoke tests (Python stdlib only) |

## Test it

```sh
python3 tests/smoke.test.py
```

The suite checks HTML structure/wiring, JS syntax-level sanity, CSS theme coverage,
and simulates the storage round-trip logic. For a manual pass: create a note, reload
the page (it should persist), edit it, pin it, search for it, delete it, hit undo.
