# Diseño · Prioridad 4 (Arquitectura, limpieza y robustez)

**Fecha:** 2026-12-06  
**Rama:** `feat/prioridad-4`  
**Opción elegida:** Opción A (calendario SEP desacoplado por ciclo + fechas importantes personalizadas por grupo)

## Alcance

### 1. Motor único de impresión (`print.js`)
- Se centralizan las utilidades compartidas `collectPrintCssRules(styleSheets)` y `withPrintFrame({ widthMm, heightMm, extraCss }, callback)` en `print.js`.
- Se consolidan `fitAttendanceToPage(print)` (antes en `attendance.js`) y `fitGeneralReportPages` / `fitGeneralReportToPage` / `fitGeneralReportsToPages` (antes en `student-report.js`) dentro de `print.js`, conservando los nombres globales existentes.
- `printTaskSummary` (`tasks.js`) reutiliza `withPrintFrame` en lugar de duplicar la creación del `iframe` y la lectura de hojas CSS.
- `fitStudentReportPage(print, page)` reemplaza `page.style.zoom` por `--student-report-scale` + `transform: scale(...)` en `@media print` (`styles.css`) para compatibilidad uniforme entre navegadores.
- `index.html` carga `print.js` inmediatamente después de `app.js`.

### 2. Limpieza segura de código muerto y CSS huérfano
- En `app.js`: se retiran `addEvaluation()`, `case 'add-evaluation':`, `'instrument-dialog'` en `modal(...)`, las 5 entradas sin uso en `navigationIcon()` y la generación de 12 objetos vacíos en `s.evaluations` al crear grupos con configuración estándar.
- En `styles.css`: se eliminan selectores huérfanos de módulos ya retirados (`.pda-list`, `.content-tabs`, `.content-matrix`, `.level-*`, `.curriculum-print-*`, `.instrument-*`, `.ice-*`, `.idai-*`).
- Se conserva íntegra la compatibilidad de `validateBackup`, `deleteGroupData`, `deleteStudent` y `drive-sync-model.js` con respaldos históricos que incluyan `ICE e IDAI`, `curriculumProgress` o `evaluations`.

### 3. Calendario escolar desacoplado por ciclo y fechas del grupo (`sep-calendar.js`, `dashboard.js`, `app.js`)
- Se extrae el calendario `2026-2027` a `sep-calendar.js` dentro de `sepSchoolCalendars` indexado por ciclo normalizado (`normalizeSchoolCycle`, `sepCalendarEventsForCycle`).
- `dashboard.js` combina eventos SEP del ciclo activo con `group.customEvents`, permite agregar y eliminar fechas importantes propias del grupo (con `end` exclusivo acorde con el formato SEP y escape HTML en vistas), y muestra un aviso claro cuando un ciclo aún no cuenta con calendario SEP precargado.
- `app.js` valida `g.customEvents` dentro de `validateBackup` para conservar integridad en respaldos cifrados y sincronización en Drive sin cambiar el formato v1.

### 4. Seguridad, PWA y verificación (`vercel.json`, `sw.js`, `README.md`)
- Se añade la cabecera `Strict-Transport-Security: max-age=63072000; includeSubDomains` en `vercel.json` (sin `preload`).
- Se agrega `sep-calendar.js` a `ASSETS` en `sw.js` y se incrementa `CACHE_NAME` a `agenda-digital-v42`.
- Verificación completa mediante `node --test *.test.mjs`.
