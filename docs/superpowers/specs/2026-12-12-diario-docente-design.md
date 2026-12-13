# Diseño: Diario docente y pendientes del grupo

**Fecha:** 2026-12-12
**Rama:** `feat/diario-docente`

## 1. Objetivo y alcance
Separar la libreta operativa del docente respecto a **Incidencias** (actas formales con folio y firmas por alumno) y **Tareas** (actividades evaluables con entregas/calificaciones). La nueva sección **Diario** concentra:
- Pendientes del grupo marcables (`Pendiente`)
- Notas diarias de clase (`Diario de clase`)
- Acuerdos de junta de padres (`Acuerdo de junta`)
- Comisiones y roles semanales (`Comisión / rol`)
- Materiales o recados encargados (`Materiales / recado`)

## 2. Modelo de datos y compatibilidad
Se almacena en `state.records` usando `type: 'Diario'` (mismo arreglo sincronizado que `Incidencias` e `ICE e IDAI`):

```js
{
  id: '...',
  group: '<groupId>',
  type: 'Diario',
  date: '2026-12-12',          // YYYY-MM-DD
  category: 'Pendiente',       // 'Pendiente' | 'Diario de clase' | 'Acuerdo de junta' | 'Comisión / rol' | 'Materiales / recado'
  title: 'Traer cartulina',    // requerido, 1..140 caracteres
  body: 'Equipos de 4...',     // opcional, <=2000 caracteres
  isTask: true,                // booleano: si tiene casilla de completado
  done: false,                 // booleano: estado del pendiente
  pinned: false,               // booleano: fijado al inicio
  grade: ''                    // '' (todo el grupo) o '1'..'6' en multigrado
}
```

- **Google Drive:** `drive-sync-model.js` ya rastrea, compacta y resuelve conflictos sobre `records` por `id` sin alterar `version: 1`.
- **Respaldos:** `validateBackup()` valida fecha, categoría permitida, título obligatorio/longitud, detalle <=2000 caracteres, booleanos (`isTask`, `done`, `pinned`) y `grade` válido.
- **Eliminación de grupo:** `deleteGroupData()` ya purga todos los `records` del grupo.

## 3. Experiencia de usuario
- **Navegación:** nueva sección `Diario` después de `Incidencias` y antes de `Cumpleaños`. Atajos ampliados de `Alt+1`–`Alt+8` (`Alt+7` Diario, `Alt+8` Cumpleaños) y `/` enfoca `#diary-search` cuando estás en Diario.
- **Captura rápida en 1 renglón:** formulario superior (`#diary-quick-form`) con título + categoría para agregar una entrada inmediata con fecha local de hoy.
- **Filtros y orden:** búsqueda en tiempo real (`#diary-search`), filtro por categoría (`#diary-category-filter`), filtro por estado (`all | open | done | notes | pinned`) y filtro multigrado compartido (`multiGradeFilterBar()` / `activeGradeFilter()`).
  - Ordenamiento: Fijados → Pendientes abiertos → Notas → Completados → Fecha descendente.
- **Privacidad:** el detalle (`body`) usa `.privacy-mask` para ocultarse junto con datos sensibles al proyectar.
- **Inicio (`dashboard.js`):** tarjeta rápida *Pendientes del grupo* dentro de *Atención oportuna* (hasta 4 pendientes abiertos con casilla en un clic) + botón rápido `Nota en diario` en la tarjeta *Hoy*.
- **Impresión y CSV:** `printDiary()` usa el motor unificado `withPrintFrame()` / `fitStudentReportPage()` de `print.js` en Carta vertical; `exportDiaryCsv()` exporta la vista filtrada con `export-csv.js`.
