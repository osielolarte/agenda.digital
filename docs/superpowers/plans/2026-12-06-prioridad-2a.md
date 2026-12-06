# Prioridad 2A (Agenda Digital) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved Block 2A improvements: batch group PDF printing and opt-in incidents/notes in General Student Reports (unchecked by default), editable grades for incomplete (`I`) task deliveries and unified "Imprimir concentrado" modal, and Excel-compatible UTF-8 BOM CSV export (`export-csv.js`) for Attendance and Evaluations.

**Architecture:** Zero-dependency vanilla JS SPA + IndexedDB + PWA Service Worker (`sw.js`) tested via `node --test *.test.mjs`.

**Tech Stack:** Vanilla JavaScript, HTML/CSS Print Media, IndexedDB, Node.js `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-06-prioridad-2a-design.md`

---

### Task 1: Batch group General Student Reports + opt-in incidents & notes
**Files:** `student-report.js`, `app.js`, `styles.css`, `student-report.test.mjs`
- [ ] Write failing tests for optional incidents/notes (escaped, unchecked by default) and `buildGroupStudentReportsHtml`.
- [ ] Verify tests fail.
- [ ] Implement in `student-report.js`, `app.js`, and `styles.css`.
- [ ] Verify `node --test student-report.test.mjs` passes and commit.

### Task 2: Editable incomplete (`I`) grades & unified "Imprimir concentrado"
**Files:** `tasks.js`, `tasks.test.mjs`
- [ ] Write failing tests for editable `I` grades and `'all'` / all 7 kinds in `taskPrintBatches` & `taskPrintTitle`.
- [ ] Verify tests fail.
- [ ] Implement in `tasks.js`.
- [ ] Verify `node --test tasks.test.mjs` passes and commit.

### Task 3: Excel-compatible CSV export (`export-csv.js`, Attendance & Evaluations)
**Files:** `export-csv.js`, `attendance.js`, `evaluations.js`, `index.html`, `export-csv.test.mjs`
- [ ] Write failing tests in `export-csv.test.mjs`.
- [ ] Verify tests fail.
- [ ] Implement `export-csv.js`, wire buttons/handlers in `attendance.js` and `evaluations.js`, load script in `index.html`.
- [ ] Verify `node --test export-csv.test.mjs evaluations.test.mjs` passes and commit.

### Task 4: Update Service Worker (`v39`), README, and run full verification
**Files:** `sw.js`, `README.md`
- [ ] Bump `CACHE_NAME` to `39` and include `export-csv.js` in `ASSETS` in `sw.js`.
- [ ] Update `README.md`.
- [ ] Run `node --test *.test.mjs`, commit, and re-run full verification.
