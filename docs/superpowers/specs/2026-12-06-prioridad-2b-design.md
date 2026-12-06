# Diseño · Bloque 2B (`agenda.digital`)

Fecha: 2026-12-06

## 1. Intención y porqué
- **Alertas tempranas en Inicio:** convertir la pantalla principal en un resumen diario accionable que avise automáticamente qué alumnos requieren apoyo académico o de asistencia, quién cumple años esta semana y qué incidencias siguen pendientes.
- **Archivar y eliminar grupos:** permitir cerrar ciclos escolares anteriores sin perder el historial (ni mezclarlos con el grupo actual) y borrar grupos creados por error junto con todos sus registros relacionados.

## 2. Objetivos, no-objetivos y anti-objetivos
- **Objetivos:**
  - Mostrar en **Inicio** una tarjeta **Atención oportuna** con alumnos en riesgo, cumpleaños próximos (hoy y próximos 7 días) e incidencias abiertas/en seguimiento, con accesos directos a cada sección o informe.
  - Permitir **Archivar / Reactivar** grupos con separación clara en el selector superior (`Grupos activos` / `Archivados`) y **Eliminar** grupos mediante confirmación explícita escribiendo `ELIMINAR`.
- **No-objetivos:**
  - No se agrega modo de solo lectura forzado en grupos archivados.
  - No se añaden notificaciones push del navegador ni correos automáticos.
- **Anti-objetivos:**
  - Generar falsas alertas de asistencia al inicio del mes cuando apenas hay 1 o 2 días capturados.
  - Dejar registros huérfanos tras eliminar un grupo, lo cual rompería `validateBackup` o la sincronización con Drive.
  - Romper respaldos o dispositivos ya sincronizados con Drive (el campo `archived` es opcional y retrocompatible).

## 3. Restricciones
- JavaScript vanilla sin dependencias, compatible con la CSP actual y pruebas con `node --test *.test.mjs`.
- `validateBackup` valida `g.archived` como booleano opcional y prefiere un grupo activo al elegir `s.active` por defecto.
- Incrementar `CACHE_NAME` en `sw.js` (`v39` → `v40`).

## 4. Enfoques considerados
- **Opción A (elegida):** separar activos y archivados con `<optgroup>` en el selector superior `#group`, gestionar Archivar/Reactivar/Eliminar desde **Editar grupo** y mostrar una banda discreta con **Reactivar grupo** al consultar uno archivado.
- **Opción B (descartada):** ocultar los archivados en un diálogo aparte.

## 5. Diseño por componente
- **Inicio (`dashboard.js`, `styles.css`):** tarjeta **Atención oportuna** con: (1) Alumnos en riesgo (campo < aprobatoria en periodo activo o último iniciado, o < 80 % asistencia mensual con >= 3 días evaluables), (2) Cumpleaños en hoy y próximos 7 días (con cruce diciembre → enero), (3) Incidencias abiertas/en seguimiento (top 3 + enlace). Banda superior cuando `g.archived === true`.
- **Grupos (`app.js`):** `groupSelectorOptions`, `toggleArchiveGroup`, `deleteGroupModal` (confirmación `ELIMINAR`) y `deleteGroupData` limpiando todas las colecciones.
