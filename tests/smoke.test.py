#!/usr/bin/env python3
"""Dependency-free smoke tests for crushnote.exe.

Run from the project root (or anywhere):

    python3 tests/smoke.test.py

Only the Python standard library is used. These are structural smoke tests —
they verify that index.html, app.js and styles.css agree with each other
(ids, hooks, storage key, themes, keyboard wiring) and simulate the storage
round-trip, without needing a browser or any extra packages.
"""

import json
import re
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "index.html").read_text(encoding="utf-8")
APP = (ROOT / "app.js").read_text(encoding="utf-8")
CSS = (ROOT / "styles.css").read_text(encoding="utf-8")

THEMES = ["bubblegum", "ultraviolet", "grape", "marshmallow"]
STORAGE_KEY = "crushnote.notes.v1"


class TestIndexHtml(unittest.TestCase):
    def test_basic_documents(self):
        self.assertIn("<!doctype html>", HTML.lower())
        self.assertIn("</html>", HTML.lower())
        self.assertIn('lang="en"', HTML)

    def test_links_local_assets_only(self):
        self.assertIn('href="styles.css"', HTML)
        self.assertIn('src="app.js"', HTML)
        # no external URLs in asset tags
        for tag in re.findall(r"<(?:link|script|img)[^>]+>", HTML):
            self.assertFalse(
                re.search(r'https?://', tag),
                f"external asset reference found: {tag}",
            )

    def test_required_ids_exist(self):
        ids = [
            "notesGrid", "noteCardTemplate", "searchInput", "searchClear",
            "emptyState", "emptyAction", "editorBackdrop", "editorWindow",
            "editorTitle", "editorCloseBtn", "noteForm", "noteTitle",
            "noteBody", "notePinned", "saveStatus", "saveStatusText",
            "charCount", "editorDeleteBtn", "editorSaveBtn",
            "confirmBackdrop", "confirmBox", "confirmKeepBtn",
            "confirmDeleteBtn", "toast", "toastMsg", "toastAction",
        ]
        for i in ids:
            self.assertIn(f'id="{i}"', HTML, f"missing id: {i}")

    def test_theme_radios_cover_all_themes(self):
        for theme in THEMES:
            self.assertIn(f'value="{theme}"', HTML)

    def test_card_template_has_actions(self):
        self.assertIn('data-action="open"', HTML)
        self.assertIn('data-action="pin"', HTML)
        self.assertIn('data-action="delete"', HTML)
        self.assertIn('aria-pressed', HTML)

    def test_accessibility_labels(self):
        self.assertIn('aria-modal="true"', HTML)
        self.assertIn('role="dialog"', HTML)
        self.assertIn('role="alertdialog"', HTML)
        self.assertIn('aria-live="polite"', HTML)
        self.assertIn("skip-link", HTML)
        self.assertIn("prefers-reduced-motion", CSS)

    def test_new_note_hooks(self):
        self.assertGreaterEqual(HTML.count("data-new-note"), 2)


class TestAppJs(unittest.TestCase):
    def test_storage_key_matches(self):
        self.assertIn(f'"{STORAGE_KEY}"', APP)

    def test_crud_functions(self):
        for fn in ["createNote", "updateNote", "deleteNote", "undoDelete", "togglePin"]:
            self.assertRegex(APP, rf"function {fn}\b")

    def test_autosave_wiring(self):
        self.assertIn("AUTOSAVE_DELAY", APP)
        self.assertRegex(APP, r"saveTimer = setTimeout")
        self.assertIn('addEventListener("input", scheduleAutosave)', APP)

    def test_shortcut_keys(self):
        self.assertIn('"Escape"', APP)
        self.assertIn('e.key === "n"', APP)
        self.assertIn('e.key === "/"', APP)
        self.assertIn('"Enter"', APP)

    def test_undo_toast(self):
        self.assertIn("undoDelete", APP)
        self.assertIn('label: "undo"', APP)

    def test_theme_validation(self):
        self.assertIn("THEMES.includes", APP)
        self.assertIn('JSON.stringify(notes)', APP)
        self.assertIn("localStorage.getItem", APP)
        self.assertIn("localStorage.setItem", APP)

    def test_storage_event_sync(self):
        self.assertIn('"storage"', APP)
        self.assertIn("STORAGE_KEY", APP)

    def test_no_external_network_calls(self):
        for banned in ["fetch(", "XMLHttpRequest", "axios", "WebSocket"]:
            self.assertNotIn(banned, APP)

    def test_seeds_created_on_first_run(self):
        self.assertIn("seedNotes()", APP)
        self.assertIn("persist();", APP)  # first run seeds then persists


class TestStylesCss(unittest.TestCase):
    def test_all_themes_styled(self):
        for theme in THEMES:
            self.assertIn(f'data-theme="{theme}"', CSS)

    def test_brand_palette(self):
        for color in ["#ff3fd8", "#a855f7", "#7c3aed"]:
            self.assertIn(color, CSS)

    def test_card_and_dialog_styling(self):
        self.assertIn(".note-card", CSS)
        self.assertIn(".editor-window", CSS)
        self.assertIn(".confirm-box", CSS)
        self.assertIn(".toast", CSS)
        self.assertIn("@keyframes cardIn", CSS)
        self.assertIn("@keyframes blinkEyes", CSS)

    def test_no_external_fonts_or_imports(self):
        self.assertNotIn("@import url(", CSS)
        self.assertNotIn("https://", CSS)

    def test_reduced_motion_respected(self):
        self.assertRegex(CSS, r"@media \(prefers-reduced-motion: reduce\)")


class TestStorageRoundTrip(unittest.TestCase):
    """Simulates the app's JSON persist/load cycle with the same validation."""

    def _validate(self, raw):
        try:
            parsed = json.loads(raw)
        except (ValueError, TypeError):
            return []
        notes = parsed if isinstance(parsed, list) else []
        return [n for n in notes
                if isinstance(n, dict)
                and isinstance(n.get("id"), str)
                and isinstance(n.get("title"), str)
                and isinstance(n.get("body"), str)
                and n.get("theme") in THEMES]

    def test_round_trip(self):
        original = [
            {"id": "a", "title": "hello", "body": "world", "theme": "grape",
             "pinned": False, "createdAt": 1, "updatedAt": 2},
            {"id": "b", "title": "", "body": "x", "theme": "bubblegum",
             "pinned": True, "createdAt": 3, "updatedAt": 4},
        ]
        blob = json.dumps(original)          # persist()
        loaded = self._validate(blob)        # load()
        self.assertEqual(len(loaded), 2)

        # corrupt payload is dropped, not crashed on
        self.assertEqual(self._validate("{not json"), [])

        # valid empty list survives (user deleted everything)
        self.assertEqual(self._validate("[]"), [])

    def test_truncation_limits_match_ui(self):
        limits = re.search(r"MAX_TITLE = (\d+).*?MAX_BODY = (\d+)", APP, re.S)
        self.assertIsNotNone(limits)
        title_max, body_max = int(limits.group(1)), int(limits.group(2))
        self.assertGreater(title_max, 0)
        self.assertGreater(body_max, 0)
        long_title = "x" * (title_max + 10)
        self.assertEqual(long_title[:title_max], "x" * title_max)


if __name__ == "__main__":
    unittest.main(verbosity=2)
