# Diseño · Prioridad 3 (`agenda.digital`)

Fecha: 2026-12-06

## 1. Intención y porqué
- **Captura rápida con teclado y sin saltos de scroll:** agilizar el vaciado de calificaciones y el pase de lista en grupos grandes sin perder la posición de la pantalla ni el foco del cursor al buscar alumnos.
- **Pegar lista enriquecida desde Excel:** evitar capturar uno por uno CURP, fecha de nacimiento, sexo, tutor y teléfono al inicio del ciclo escolar cuando ya se tienen en una hoja de cálculo.
- **Aviso controlado de actualización sin conexión:** evitar que una pestaña abierta se quede trabajando con código en caché antiguo cuando se despliega una mejora, sin interrumpir nunca una captura en curso.

## 2. Objetivos, no-objetivos y anti-objetivos
- **Objetivos:**
  - Navegación con `Enter`, `Shift+Enter`, `↓` y `↑` entre alumnos en Tareas (calificación y observación).
  - Conservación de scroll de ventana y tabla en Asistencia, y filtrado en vivo de Alumnos sin reconstruir `#main`.
  - Detección automática en **Pegar lista** de columnas pegadas desde Excel/Sheets manteniendo 100 % compatible el pegado simple de solo nombres.
  - Aviso discreto con botón **Actualizar ahora** cuando el Service Worker descarga una versión nueva, guardando pendientes antes de recargar.
- **No-objetivos:**
  - No se importa archivo binario `.xlsx` (se trabaja directamente copiando y pegando desde Excel/Sheets).
  - No se fuerza recarga automática sin permiso del docente.
- **Anti-objetivos:**
  - Perder notas sin guardar al pulsar **Actualizar ahora** o recargar bruscamente una pestaña abierta porque otra pestaña actualizó.
  - Romper el formato de pegado simple actual («ApellidoP ApellidoM Nombre» o «Apellidos, Nombre»).

## 3. Restricciones
- JavaScript vanilla sin dependencias, CSP estricta, compatible con `node --test *.test.mjs`.
- Mantener compatibilidad con `sw.test.mjs` e incrementar `CACHE_NAME` en `sw.js` (`v40` → `v41`).

## 4. Enfoques considerados
- **Opción A (elegida) — `waiting` controlado con botón «Actualizar ahora»:** el nuevo Service Worker espera hasta que el usuario confirma la actualización; primero vacía cambios pendientes y luego activa y recarga limpiamente.
- **Opción B (descartada) — `skipWaiting` automático + aviso pasivo.**

## 5. Diseño por componente
- **Teclado y fluidez (`tasks.js`, `app.js`):** `findAdjacentTaskInput` + `keydown` para `Enter`/`Shift+Enter`/`ArrowUp`/`ArrowDown` en `.task-score` y `.task-note`; `studentsResultsMarkup()` para filtrar `#students-results` sin recrear `#search`; preservación de scroll en `render()`.
- **Pegar lista (`app.js`):** `normalizeBirthDate`, `normalizeSex` y `parsePastedStudents` para filas simples y filas tabuladas de Excel con o sin encabezados.
- **Actualización PWA (`sw.js`, `app.js`, `styles.css`):** `sw.js` espera `{ type: 'SKIP_WAITING' }`; `watchServiceWorkerRegistration` muestra `#update-banner` y recarga solo la pestaña que solicitó la actualización tras `flushTaskInputs()` + `saveQueue`.
