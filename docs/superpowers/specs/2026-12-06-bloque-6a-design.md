# Diseño · Bloque 6A (Herramientas pedagógicas 1–4)

**Fecha:** 2026-12-06  
**Rama:** `feat/bloque-6a`

## Alcance
1. **Observaciones por periodo y firma de enterado del tutor (`student-report.js`, `app.js`, `styles.css`):**
   - Campo opcional `student.periodObservations` (`{ [periodId]: string }`), validado en `validateBackup` y sincronizado en Drive v1.
   - Modal con banco rápido de frases frecuentes y edición libre por trimestre; opciones para incluir observaciones y firma de enterado del tutor en el informe individual y en lote.
2. **Citatorios imprimibles para familias (`student-report.js`, `app.js`, `incidents.js`, `styles.css`):**
   - Generación desde *Alumnos* o desde cualquier tarjeta de *Incidencias* con opción de **2 copias en una hoja Carta** (original y acuse recortable) vía `print.js`.
3. **Duplicar actividad, filtros rápidos y CSV en Tareas (`tasks.js`):**
   - Búsqueda por título/descripción, filtro por tipo de actividad, botón **Duplicar** (incluso desde periodos cerrados) y exportación CSV (`tasksCsvData`).
4. **Motivo breve en faltas justificadas, retardos y faltas (`attendance.js`, `app.js`, `styles.css`):**
   - Campo opcional `a.note` (<= 240 caracteres) en registros diarios `J`, `R` o `F`, editable desde la lista del día y visible como `title` en el concentrado mensual.
