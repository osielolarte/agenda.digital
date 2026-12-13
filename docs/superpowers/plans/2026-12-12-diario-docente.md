# Plan de implementación: Diario docente y pendientes del grupo

**Rama:** `feat/diario-docente`
**Cero dependencias externas** (Vanilla JS/CSS/HTML, `node --test`, `e2e/smoke.mjs`).

## Pasos
1. **Rama y documentación:** crear `feat/diario-docente` y registrar diseño/plan en `docs/superpowers/`.
2. **Fase Roja (TDD):** crear `diary.test.mjs` con pruebas de validación en `validateBackup`, captura rápida, filtros/ordenamiento/multigrado, exportación CSV segura, HTML de impresión escapado, tarjeta *Pendientes del grupo* en `dashboard.js`, sincronización en `drive-sync-model.js`/`drive-sync.js`, atajos `Alt+7`/`Alt+8` y precarga en `sw.js`.
3. **Implementación de `diary.js`:** crear `diary.js` con renderizado, captura rápida, modal de edición/alta, toggles `done`/`pin`, eliminación vía `confirmDialog`, CSV y vista de impresión delegada a `print.js`.
4. **Integración:** actualizar `app.js` (navegación, atajos, `validateBackup`), `dashboard.js`, `drive-sync.js`, `index.html`, `styles.css`, `sw.js` (`v46`), `README.md` y `SECURITY_REVIEW.md`.
5. **Verificación completa y cierre:** ejecutar `node --test *.test.mjs` y `node e2e/smoke.mjs`, confirmar conteo exacto de pruebas en `SECURITY_REVIEW.md` y realizar commit limpio en `feat/diario-docente`.
