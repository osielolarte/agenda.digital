# Diseño · Bloque 2A (`agenda.digital`)

Fecha: 2026-12-06

## 1. Intención y porqué
- **Informes generales masivos y personalizables:** ahorrar el trabajo de abrir e imprimir alumno por alumno en entregas de boletas o juntas, y permitir incluir incidencias y notas del alumno solo cuando el docente lo decida (desmarcadas por defecto para evitar exponer apuntes privados por error).
- **Tareas más flexibles y concentrados completos:** permitir calificar con libertad entregas incompletas (`I`) sin quedar atado a `5`, y poder imprimir concentrados de cualquier tipo de actividad (exámenes, proyectos, exposiciones, etc.).
- **Exportación a CSV para Excel:** evitar recapturar manualmente listas de asistencia o concentrados de calificaciones al trabajar con hojas de cálculo o plataformas oficiales.

## 2. Objetivos, no-objetivos y anti-objetivos
- **Objetivos:**
  - Imprimir todo el grupo en un solo PDF (1 hoja Carta vertical por alumno, autoescalada y con firmas) con opciones desmarcadas por defecto para incidencias, notas y alumnos dados de baja.
  - Permitir editar la calificación de entregas incompletas (`I`) y abrir un diálogo único **Imprimir concentrado** para todos los tipos de actividad.
  - Exportar **Asistencia → Mes completo** y **Evaluaciones → Concentrado** a CSV listo para Excel en español.
- **No-objetivos:**
  - No se añaden alertas de Inicio ni archivo/eliminación de grupos todavía (Bloque 2B).
  - No se exportan archivos binarios `.xlsx` con librerías externas (100 % vanilla JS).
- **Anti-objetivos:**
  - Que el diálogo modal aparezca encima del PDF al imprimir desde un modal.
  - Que un alumno genere una hoja en blanco extra al final del PDF masivo o que las notas internas se impriman sin haberlo pedido.
  - Que celdas con texto que empiece por `=`, `+`, `-` o `@` se ejecuten como fórmulas al abrir el CSV en Excel.

## 3. Restricciones
- JavaScript vanilla sin dependencias, compatible con la CSP actual y pruebas con `node --test *.test.mjs`.
- Mantener 100 % de compatibilidad con las pruebas y firmas actuales (`generalStudentReport(student)`, `taskPrintBatches(kind)`, `taskPrintDescriptions(entries)`).
- Registrar `export-csv.js` en `index.html` y en `ASSETS` de `sw.js`, incrementando `CACHE_NAME` (`v38` → `v39`).

## 4. Enfoques considerados
- **Opción 1 (elegida):** botón único **Imprimir concentrado** con diálogo de selección de tipo en Tareas + módulo dedicado `export-csv.js`.
- **Opción 2 (descartada):** tercer desplegable inline en la barra de Tareas + CSV dentro de `print.js`.

## 5. Diseño por componente
- **Informes (`student-report.js`, `app.js`, `styles.css`):** casillas *Incluir incidencias* e *Incluir notas del alumno* desmarcadas por defecto en vista individual y en diálogo **Imprimir informes del grupo** (más *Incluir alumnos dados de baja*); escalado independiente por página dentro de un único iframe oculto.
- **Tareas (`tasks.js`):** al marcar `I` sin nota previa sugiere `Math.min(5, task.maxScore || 10)` sin bloquear el input ni alterar `maxScore`; `N` conserva `0` automático. Diálogo **Imprimir concentrado** para **Todos los tipos** o cualquier tipo individual.
- **CSV (`export-csv.js`, `attendance.js`, `evaluations.js`, `index.html`, `sw.js`):** BOM UTF-8 (`\uFEFF`), CRLF (`\r\n`), neutralización de fórmulas y celdas vacías (`''`) para calificaciones pendientes.
