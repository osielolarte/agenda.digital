# Diseño · Bloque 6B (Puntos 5–9)

**Fecha:** 2026-12-06  
**Rama:** `feat/bloque-6b`

## Alcance
1. **Filtro por grado en grupos multigrado (`app.js`, `attendance.js`, `evaluations.js`, `tasks.js`, `styles.css`):**
   - Barra rápida (`Todos | 1.º | ...`) cuando `groupType === 'multi'` con 2+ grados; filtra Alumnos, Asistencia, Evaluaciones y Tareas y se reinicia al cambiar de grupo.
2. **Tarjeta comparativa «Mis grupos» (`dashboard.js`, `styles.css`):**
   - Visible en *Inicio* cuando hay 2+ grupos activos; muestra nombre, ciclo, alumnos, asistencia de hoy, incidencias pendientes y botón rápido de cambio de grupo.
3. **Verificador de respaldos sin restaurar y medidor de almacenamiento (`backup-crypto.js`, `app.js`, `index.html`):**
   - Valida respaldos cifrados o JSON antiguos sin modificar `state`, mostrando conteos y uso estimado del almacenamiento local.
4. **Revocación real del token OAuth al desconectar Drive (`api/drive-auth.js`):**
   - En `action=disconnect` llama en *best-effort* a `https://oauth2.googleapis.com/revoke` antes de limpiar las cookies locales.
5. **Atajos de teclado globales y guía rápida (`app.js`, `index.html`, `styles.css`):**
   - `/`, `Alt+1`..`Alt+7` y `?` (más botón **Atajos** en pie de página), ignorando entradas de texto o diálogos abiertos.
