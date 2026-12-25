/* crushnote.exe — local-first notes. no deps, no network, just localStorage. */
(() => {
  "use strict";

  const STORAGE_KEY = "crushnote.notes.v1";
  const THEMES = ["bubblegum", "ultraviolet", "grape", "marshmallow"];
  const MAX_TITLE = 80;
  const MAX_BODY = 4000;
  const AUTOSAVE_DELAY = 450;

  const $ = (id) => document.getElementById(id);

  const els = {
    grid: $("notesGrid"),
    count: $("noteCount"),
    template: $("noteCardTemplate"),
    search: $("searchInput"),
    searchClear: $("searchClear"),
    searchKbd: $("searchKbd"),
    empty: $("emptyState"),
    emptyFace: $("emptyFace"),
    emptyKicker: $("emptyKicker"),
    emptyTitle: $("emptyTitle"),
    emptyText: $("emptyText"),
    emptyAction: $("emptyAction"),
    emptyActionLabel: $("emptyActionLabel"),
    editorBackdrop: $("editorBackdrop"),
    editorWindow: $("editorWindow"),
    editorTitle: $("editorTitle"),
    editorMode: $("editorMode"),
    editorClose: $("editorCloseBtn"),
    form: $("noteForm"),
    title: $("noteTitle"),
    body: $("noteBody"),
    charCount: $("charCount"),
    pinned: $("notePinned"),
    saveStatus: $("saveStatus"),
    saveStatusText: $("saveStatusText"),
    deleteBtn: $("editorDeleteBtn"),
    saveBtn: $("editorSaveBtn"),
    saveLabel: $("editorSaveLabel"),
    shortcut: $("editorShortcut"),
    confirmBackdrop: $("confirmBackdrop"),
    confirmBox: $("confirmBox"),
    confirmText: $("confirmText"),
    confirmKeep: $("confirmKeepBtn"),
    confirmDelete: $("confirmDeleteBtn"),
    toast: $("toast"),
    toastMsg: $("toastMsg"),
    toastAction: $("toastAction"),
    toastClose: $("toastClose"),
  };

  /* ---------------- state & storage ---------------- */

  let notes = [];
  let query = "";
  let editingId = null;      // id of note being edited, or null for a new draft
  let draftDirty = false;
  let saveTimer = null;
  let pendingDeleteId = null;
  let lastDeleted = null;    // { note, index } for undo
  let toastTimer = null;
  let lastFocused = null;
  let storageOk = true;

  const uid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : "n-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9));

  function seedNotes() {
    const now = Date.now();
    return [
      {
        id: uid(),
        title: "welcome to crushnote ♡",
        body: "this is your little corner of the internet.\n\nclick any card to open it. everything you write saves automatically, right here in this browser — no cloud, no account, no nonsense.",
        theme: "bubblegum",
        pinned: true,
        createdAt: now - 3000,
        updatedAt: now - 3000,
      },
      {
        id: uid(),
        title: "tiny to-do",
        body: "☐ drink some water\n☐ stretch like a cat\n☐ write one nice thing about today",
        theme: "ultraviolet",
        pinned: false,
        createdAt: now - 2000,
        updatedAt: now - 2000,
      },
      {
        id: uid(),
        title: "psst… shortcuts",
        body: "N → new note\n/ → search\nesc → close things\n⌘/ctrl + enter → save & close\n\nhover a card. the little blob likes you.",
        theme: "grape",
        pinned: false,
        createdAt: now - 1000,
        updatedAt: now - 1000,
      },
    ];
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        notes = seedNotes();
        persist();
        return;
      }
      const parsed = JSON.parse(raw);
      notes = Array.isArray(parsed) ? parsed.filter(isValidNote) : [];
    } catch {
      notes = seedNotes();
      storageOk = false;
    }
  }

  function isValidNote(n) {
    return n && typeof n.id === "string" && typeof n.title === "string" &&
      typeof n.body === "string" && THEMES.includes(n.theme);
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
      storageOk = true;
      return true;
    } catch {
      storageOk = false;
      return false;
    }
  }

  /* ---------------- helpers ---------------- */

  const byId = (id) => notes.find((n) => n.id === id);

  function sortedNotes() {
    return [...notes].sort((a, b) =>
      (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt));
  }

  function matchesQuery(n) {
    if (!query) return true;
    const q = query.toLowerCase();
    return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
  }

  function timeAgo(ts) {
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 10) return "just now";
    if (s < 60) return s + "s ago";
    const m = Math.floor(s / 60);
    if (m < 60) return m + "m ago";
    const h = Math.floor(m / 60);
    if (h < 24) return h + "h ago";
    const d = Math.floor(h / 24);
    if (d < 7) return d + "d ago";
    return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function fileName(n) {
    const slug = (n.title.trim() || "untitled")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 18) || "untitled";
    return slug + ".txt";
  }

  function setSaveState(state, text) {
    els.saveStatus.dataset.state = state;
    els.saveStatusText.textContent = text;
  }

  /* ---------------- rendering ---------------- */

  function render() {
    const visible = sortedNotes().filter(matchesQuery);
    els.count.textContent = `(${visible.length}${query ? "/" + notes.length : ""})`;
    els.grid.replaceChildren();

    if (visible.length === 0 && !query && notes.length === 0) {
      showEmpty("empty");
      return;
    }
    if (visible.length === 0 && query) {
      showEmpty("search");
      return;
    }
    els.empty.hidden = true;

    visible.forEach((n, i) => els.grid.appendChild(buildCard(n, i)));

    if (!query) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "add-card";
      add.style.setProperty("--i", visible.length);
      add.setAttribute("aria-label", "Create a new note");
      add.innerHTML = `
        <span class="add-card-inner">
          <span class="add-plus" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" focusable="false"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>
          </span>
          <span class="add-label">new note</span>
          <span class="add-hint">or press <kbd>N</kbd></span>
        </span>`;
      add.addEventListener("click", () => openEditor(null));
      els.grid.appendChild(add);
    }
  }

  function buildCard(n, i) {
    const frag = els.template.content.cloneNode(true);
    const card = frag.querySelector(".note-card");
    card.dataset.id = n.id;
    card.dataset.theme = n.theme;
    card.style.setProperty("--i", Math.min(i, 10));
    card.style.setProperty("--tilt", (i % 2 === 0 ? -1.2 : 1.2) + "deg");

    frag.querySelector(".card-file").textContent = fileName(n);
    frag.querySelector(".pin-flag").hidden = !n.pinned;

    const titleEl = frag.querySelector(".card-title");
    titleEl.textContent = n.title.trim() || "untitled";

    const excerpt = frag.querySelector(".card-excerpt");
    if (n.body.trim()) {
      excerpt.textContent = n.body.trim();
    } else {
      excerpt.textContent = "( empty note — click to fill me up )";
      excerpt.classList.add("is-empty");
    }

    const time = frag.querySelector(".card-time");
    time.textContent = timeAgo(n.updatedAt);
    time.dateTime = new Date(n.updatedAt).toISOString();
    time.title = new Date(n.updatedAt).toLocaleString();

    const hit = frag.querySelector(".card-hit");
    hit.setAttribute("aria-label", `Open note: ${n.title.trim() || "untitled"}`);
    hit.addEventListener("click", () => openEditor(n.id));

    const pinBtn = frag.querySelector('[data-action="pin"]');
    pinBtn.setAttribute("aria-pressed", String(!!n.pinned));
    pinBtn.setAttribute("aria-label", n.pinned ? "Unpin note" : "Pin note");
    pinBtn.title = n.pinned ? "Unpin" : "Pin to top";
    pinBtn.addEventListener("click", (e) => { e.stopPropagation(); togglePin(n.id); });

    const delBtn = frag.querySelector('[data-action="delete"]');
    delBtn.setAttribute("aria-label", "Delete note");
    delBtn.title = "Delete";
    delBtn.addEventListener("click", (e) => { e.stopPropagation(); askDelete(n.id); });

    return frag;
  }

  function showEmpty(mode) {
    els.empty.hidden = false;
    els.emptyFace.dataset.mode = mode;
    if (mode === "search") {
      els.emptyKicker.textContent = "[ 404: note not found ]";
      els.emptyTitle.textContent = "no matches";
      els.emptyText.textContent = `nothing matched “${query}”. try another word, or clear the search.`;
      els.emptyActionLabel.textContent = "clear search";
      els.emptyAction.onclick = clearSearch;
    } else {
      els.emptyKicker.textContent = "[ tumbleweed ]";
      els.emptyTitle.textContent = "no notes here yet";
      els.emptyText.textContent = "plant your first little thought and watch it glow.";
      els.emptyActionLabel.textContent = "new note";
      els.emptyAction.onclick = () => openEditor(null);
    }
  }

  /* ---------------- CRUD ---------------- */

  function createNote(data) {
    const now = Date.now();
    const note = {
      id: uid(),
      title: data.title.slice(0, MAX_TITLE),
      body: data.body.slice(0, MAX_BODY),
      theme: data.theme,
      pinned: !!data.pinned,
      createdAt: now,
      updatedAt: now,
    };
    notes.unshift(note);
    return note;
  }

  function updateNote(id, data) {
    const n = byId(id);
    if (!n) return null;
    n.title = data.title.slice(0, MAX_TITLE);
    n.body = data.body.slice(0, MAX_BODY);
    n.theme = data.theme;
    n.pinned = !!data.pinned;
    n.updatedAt = Date.now();
    return n;
  }

  function deleteNote(id) {
    const index = notes.findIndex((n) => n.id === id);
    if (index === -1) return;
    lastDeleted = { note: notes[index], index };
    notes.splice(index, 1);
    persist();
    render();
    showToast(`deleted “${truncate(lastDeleted.note.title.trim() || "untitled", 28)}”`, {
      label: "undo",
      onAction: undoDelete,
    });
  }

  function undoDelete() {
    if (!lastDeleted) return;
    notes.splice(Math.min(lastDeleted.index, notes.length), 0, lastDeleted.note);
    lastDeleted = null;
    persist();
    render();
    hideToast();
    showToast("note restored ♡");
  }
  function togglePin(id) {
    const n = byId(id);
    if (!n) return;
    n.pinned = !n.pinned;
    persist();
    render();
    showToast(n.pinned ? "pinned to the top ✦" : "unpinned");
  }

  const truncate = (s, len) => (s.length > len ? s.slice(0, len - 1) + "…" : s);

  /* ---------------- editor ---------------- */

  function readForm() {
    const theme = els.form.querySelector('input[name="noteTheme"]:checked');
    return {
      title: els.title.value,
      body: els.body.value,
      theme: theme ? theme.value : "grape",
      pinned: els.pinned.checked,
    };
  }

  function fillForm(n) {
    els.title.value = n ? n.title : "";
    els.body.value = n ? n.body : "";
    els.pinned.checked = n ? !!n.pinned : false;
    const theme = n ? n.theme : THEMES[Math.floor(Math.random() * THEMES.length)];
    const radio = els.form.querySelector(`input[name="noteTheme"][value="${theme}"]`);
    if (radio) radio.checked = true;
    updateCharCount();
  }

  function updateCharCount() {
    els.charCount.textContent = `${els.body.value.length} / ${MAX_BODY}`;
  }

  function openEditor(id) {
    lastFocused = document.activeElement;
    editingId = id;
    draftDirty = false;
    clearTimeout(saveTimer);

    const n = id ? byId(id) : null;
    if (id && !n) return;

    fillForm(n);
    els.editorTitle.textContent = `editor.exe — ${n ? fileName(n) : "new_note.txt"}`;
    els.editorMode.textContent = n ? "editing" : "new note";
    els.deleteBtn.hidden = !n;
    els.saveLabel.textContent = n ? "save & close" : "create note";
    setSaveState(n ? "saved" : "draft", n ? "all changes saved locally" : "draft · not saved yet");

    els.editorBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => els.title.focus());
  }

  function closeEditor({ save = true } = {}) {
    clearTimeout(saveTimer);
    if (save && draftDirty) commitDraft(false);
    els.editorBackdrop.hidden = true;
    document.body.style.overflow = "";
    editingId = null;
    draftDirty = false;
    render();
    if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
    else els.search.focus();
  }

  function commitDraft(closeAfter) {
    const data = readForm();
    const hasContent = data.title.trim() || data.body.trim();

    if (!editingId && !hasContent) {
      if (closeAfter) {
        els.editorWindow.classList.remove("shake");
        void els.editorWindow.offsetWidth;
        els.editorWindow.classList.add("shake");
        setSaveState("error", "give it a title or some text first ♡");
        els.title.focus();
        return false;
      }
      return true; // empty untouched draft: nothing to save
    }

    let ok;
    if (editingId) {
      ok = !!updateNote(editingId, data);
    } else {
      const n = createNote(data);
      editingId = n.id;
      els.deleteBtn.hidden = false;
      els.saveLabel.textContent = "save & close";
      els.editorMode.textContent = "editing";
      els.editorTitle.textContent = `editor.exe — ${fileName(n)}`;
      ok = true;
    }

    const saved = persist();
    draftDirty = false;
    if (saved) {
      setSaveState("saved", "all changes saved locally");
    } else {
      setSaveState("error", "couldn't write to localStorage — changes live in memory only");
    }
    render();
    if (closeAfter && ok) closeEditor({ save: false });
    return ok;
  }

  function scheduleAutosave() {
    draftDirty = true;
    updateCharCount();
    setSaveState("saving", "saving…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => commitDraft(false), AUTOSAVE_DELAY);
  }

  /* ---------------- delete confirm ---------------- */

  function askDelete(id) {
    const n = byId(id);
    if (!n) return;
    pendingDeleteId = id;
    lastFocused = document.activeElement;
    els.confirmText.textContent = `“${truncate(n.title.trim() || "untitled", 40)}” will be deleted from this browser. you can undo right after, but only for a moment.`;
    els.confirmBackdrop.hidden = false;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => els.confirmKeep.focus());
  }

  function closeConfirm() {
    pendingDeleteId = null;
    els.confirmBackdrop.hidden = true;
    if (els.editorBackdrop.hidden) document.body.style.overflow = "";
    if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
  }

  function confirmDelete() {
    const id = pendingDeleteId;
    closeConfirm();
    if (!id) return;
    if (editingId === id) closeEditor({ save: false });
    deleteNote(id);
    const target = els.grid.querySelector(".card-hit") ||
      (!els.empty.hidden ? els.emptyAction : null) ||
      $("newNoteBtn");
    if (target) target.focus({ preventScroll: true });
  }

  /* ---------------- toast ---------------- */

  function showToast(msg, action) {
    clearTimeout(toastTimer);
    els.toastMsg.textContent = msg;
    if (action) {
      els.toastAction.hidden = false;
      els.toastAction.textContent = action.label;
      const run = action.onAction;
      els.toastAction.onclick = () => { hideToast({ keepUndo: true }); run(); };
    } else {
      els.toastAction.hidden = true;
      els.toastAction.onclick = null;
      lastDeleted = null;
    }
    els.toast.hidden = false;
    toastTimer = setTimeout(() => hideToast(), action ? 6000 : 2600);
  }

  function hideToast({ keepUndo = false } = {}) {
    clearTimeout(toastTimer);
    els.toast.hidden = true;
    els.toastAction.hidden = true;
    els.toastAction.onclick = null;
    if (!keepUndo) lastDeleted = null;
  }

  /* ---------------- search ---------------- */

  function clearSearch() {
    query = "";
    els.search.value = "";
    els.searchClear.hidden = true;
    els.searchKbd.hidden = false;
    render();
    els.search.focus();
  }

  /* ---------------- focus trap ---------------- */

  function trapFocus(container, e) {
    const focusables = container.querySelectorAll(
      'button:not([hidden]):not(:disabled), input:not([hidden]):not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    );
    const list = [...focusables].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  /* ---------------- events ---------------- */

  document.querySelectorAll("[data-new-note]").forEach((btn) =>
    btn.addEventListener("click", () => openEditor(null)));

  els.search.addEventListener("input", () => {
    query = els.search.value.trim();
    els.searchClear.hidden = !els.search.value;
    els.searchKbd.hidden = !!els.search.value;
    render();
  });
  els.searchClear.addEventListener("click", clearSearch);

  els.title.addEventListener("input", scheduleAutosave);
  els.body.addEventListener("input", scheduleAutosave);
  els.pinned.addEventListener("change", scheduleAutosave);
  els.form.querySelectorAll('input[name="noteTheme"]').forEach((r) =>
    r.addEventListener("change", scheduleAutosave));

  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    commitDraft(true);
  });

  els.editorClose.addEventListener("click", () => closeEditor());
  els.deleteBtn.addEventListener("click", () => { if (editingId) askDelete(editingId); });

  els.editorBackdrop.addEventListener("mousedown", (e) => {
    if (e.target === els.editorBackdrop) closeEditor();
  });
  els.confirmBackdrop.addEventListener("mousedown", (e) => {
    if (e.target === els.confirmBackdrop) closeConfirm();
  });

  els.confirmKeep.addEventListener("click", closeConfirm);
  els.confirmDelete.addEventListener("click", confirmDelete);
  els.toastClose.addEventListener("click", hideToast);

  document.addEventListener("keydown", (e) => {
    const confirmOpen = !els.confirmBackdrop.hidden;
    const editorOpen = !els.editorBackdrop.hidden;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");

    if (e.key === "Escape") {
      if (confirmOpen) { closeConfirm(); return; }
      if (editorOpen) { closeEditor(); return; }
      if (document.activeElement === els.search && els.search.value) { clearSearch(); return; }
      return;
    }

    if (e.key === "Tab") {
      if (confirmOpen) trapFocus(els.confirmBox, e);
      else if (editorOpen) trapFocus(els.editorWindow, e);
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && editorOpen && !confirmOpen) {
      e.preventDefault();
      commitDraft(true);
      return;
    }

    if (typing || editorOpen || confirmOpen || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      openEditor(null);
    } else if (e.key === "/") {
      e.preventDefault();
      els.search.focus();
      els.search.select();
    }
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    try {
      const parsed = e.newValue ? JSON.parse(e.newValue) : [];
      notes = Array.isArray(parsed) ? parsed.filter(isValidNote) : [];
      if (!els.editorBackdrop.hidden && editingId && !byId(editingId)) {
        closeEditor({ save: false });
        showToast("that note was removed in another tab");
      } else {
        render();
      }
    } catch { /* ignore malformed cross-tab payloads */ }
  });

  setInterval(() => {
    document.querySelectorAll(".card-time").forEach((t) => {
      const ts = Date.parse(t.dateTime);
      if (!Number.isNaN(ts)) t.textContent = timeAgo(ts);
    });
  }, 30000);

  /* ---------------- init ---------------- */

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  els.shortcut.textContent = isMac ? "⌘↵" : "ctrl↵";

  load();
  render();

  if (!storageOk) {
    showToast("heads up: localStorage is unavailable — notes won't survive a reload");
  }

  // tiny debug/test hook (harmless in production, handy for automated checks)
  window.__crushnote = {
    get notes() { return notes.map((n) => ({ ...n })); },
    storageKey: STORAGE_KEY,
    version: "1.0.0",
  };
})();
