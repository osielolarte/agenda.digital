# Prioridad 2B (Agenda Digital) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved Block 2B improvements: early alerts panel ("Atención oportuna") in Dashboard and archiving/reactivating/deleting groups in `app.js`.

**Architecture:** Zero-dependency vanilla JS SPA + IndexedDB + PWA Service Worker (`sw.js`) tested via `node --test *.test.mjs`.

**Tech Stack:** Vanilla JavaScript, HTML/CSS, IndexedDB, Node.js `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-06-prioridad-2b-design.md`

---

### Task 1: Early alerts ("Atención oportuna") & archived banner in Dashboard
**Files:** `dashboard.js`, `styles.css`, `dashboard.test.mjs`
- [ ] Write failing tests in `dashboard.test.mjs` covering risk detection (>=3 evaluable days, academic fallback period), birthdays with year rollover, pending incidents, escaped HTML, and archived banner.
- [ ] Verify tests fail.
- [ ] Implement in `dashboard.js` and `styles.css`.
- [ ] Verify `node --test dashboard.test.mjs backup-crypto.test.mjs` passes and commit.

### Task 2: Archive, reactivate, and delete groups
**Files:** `app.js`, `backup.test.mjs`, `groups.test.mjs`
- [ ] Write failing tests in `backup.test.mjs` and `groups.test.mjs`.
- [ ] Verify tests fail.
- [ ] Implement `groupSelectorOptions`, `deleteGroupData`, `toggleArchiveGroup`, `deleteGroupModal`, and `validateBackup` updates in `app.js`.
- [ ] Verify `node --test groups.test.mjs backup.test.mjs drive-sync.test.mjs` passes and commit.

### Task 3: Bump Service Worker (`v40`), update README, and run full verification
**Files:** `sw.js`, `README.md`
- [ ] Bump `CACHE_NAME` to `40` in `sw.js` and document Block 2B features in `README.md`.
- [ ] Run `node --test *.test.mjs`, commit, and re-run full verification.
