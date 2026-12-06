# Diseño · Mejoras de Prioridad 1 (`agenda.digital`)

Fecha: 2026-12-06

## 1. Intención y porqué
- **Reapertura de periodos cerrados:** proteger trimestres ya entregados contra ediciones accidentales del propio docente, eliminando la contraseña fija `'admin'` expuesta en el código y evitando el riesgo de olvidar una clave.
- **Fecha de último respaldo:** mostrar en **Inicio** la fecha real en que se descargó el último respaldo cifrado desde ese dispositivo, en lugar de un aviso fijo que siempre afirma que nunca se ha respaldado.
- **Compactación en Google Drive:** evitar que el uso diario acumule cientos de archivos cifrados en `appDataFolder` y degrade con los meses la sincronización o la vinculación de una segunda computadora.

## 2. Objetivos, no-objetivos y anti-objetivos
- **Objetivos:**
  - Confirmación deliberada (sin contraseña) para reabrir un periodo cerrado.
  - Registro y visualización fiel de `lastBackupDate` por dispositivo.
  - Consolidación segura y automática de archivos en Drive manteniendo el formato actual `v1`.
- **No-objetivos:**
  - No se añade inicio de sesión local ni control de acceso contra terceros en el navegador.
  - No se rediseña la interfaz visual ni se cambia el formato de respaldos cifrados.
- **Anti-objetivos (lo que sería un fallo aunque compile):**
  - Perder registros o generar **falsos conflictos** en una segunda computadora que estuvo días sin conexión al compactar Drive.
  - Romper periodos ya cerrados, respaldos anteriores o navegadores con caché previa de la app.
  - Subir `lastBackupDate` como cambio de Drive (es un dato propio de cada equipo).

## 3. Restricciones
- JavaScript vanilla sin dependencias externas, compatible con la CSP actual (`vercel.json`) y ejecución de pruebas con `node --test *.test.mjs`.
- Compatibilidad total con el formato cifrado `agenda-digital-sync-v1` y las validaciones de `validateBackup` / `driveValidEntry`.
- Incrementar `CACHE_NAME` en `sw.js` (`v37` → `v38`) al modificar el shell offline.

## 4. Enfoques considerados
- **Opción A (elegida) — Compactación compatible `v1` + agrupación moderada:** agrupa ediciones rápidas (5 s) y consolida archivos en Drive subiendo un archivo nuevo en formato `v1` con las cabezas vigentes y los IDs retirados en `parents`, borrando los antiguos solo tras confirmar la subida. Elegida por ser 100 % compatible con equipos offline o en caché vieja y segura ante cortes de red.
- **Opción B (descartada) — Nuevo formato de «snapshot» (`v2`):** ahorraría marginalmente algo más de espacio a varios años vista, pero rompe compatibilidad con clientes en caché anterior y añade complejidad de migración innecesaria.

## 5. Diseño por componente

### A. Reapertura de periodos cerrados (`evaluations.js`, `README.md`)
- Se elimina la contraseña fija `'admin'` y el campo `type="password"`.
- Al pulsar **Reabrir evaluación**, el diálogo explica que las calificaciones se recalcularán con los registros actuales de asistencia y tareas, y pide escribir `REABRIR` en un campo de texto (`trim().toUpperCase() === 'REABRIR'`).
- El botón de envío dirá **Reabrir evaluación** (restaurándose a **Guardar** al cerrar el diálogo).
- Se actualizan los textos de ayuda en Configuración y al cerrar periodo para no mencionar contraseña.
- Funciona sin migración con periodos que ya estén cerrados.

### B. Fecha real de último respaldo (`backup-crypto.js`, `dashboard.js`)
- En `exportEncryptedBackup()`, tras iniciar la descarga del archivo `Respaldo-agenda-AAAA-MM-DD.json`, se guarda `state.lastBackupDate = backupDate` en IndexedDB mediante `change(...)`, excluyendo `lastBackupDate` del archivo JSON exportado.
- Como `lastBackupDate` ya está en `driveLocalFields` (`drive-sync-model.js`), no dispara subidas a Drive ni conflictos entre equipos, y `driveProjection` ya lo conserva intacto al sincronizar.
- En `dashboard.js`, se reemplaza `backup = null` por la lectura validada de `state.lastBackupDate`, activando el mensaje con la fecha real en formato `es-MX`.

### C. Compactación segura en Google Drive (`drive-sync-model.js`, `drive-sync-transport.js`, `drive-sync.js`, `README.md`)
- **Agrupación en origen:** el retraso por defecto de `driveSchedule()` pasa de `1800 ms` a `5000 ms`; retomar pestaña o cerrar diálogos sigue en `300 ms` y **Sincronizar ahora** es inmediato.
- **Cuándo compacta:** al final de un ciclo de sincronización exitoso (`drivePass`), solo si:
  1. Existen `>= 25` archivos en `appDataFolder`,
  2. No hubo archivos nuevos pendientes de aplicar en ese ciclo,
  3. `ledger.pending` está vacío, `ledger.upload` es `null`, y no hay conflictos abiertos (`driveConflicts().length === 0`).
- **Cómo construye el paquete compactado (sin falsos conflictos):**
  1. Descarga y descifra los archivos candidatos (`oldIds`) para obtener el mapa exacto de `key → IDs históricos`.
  2. Si algún archivo contenía cambios no aplicados o produce conflictos, aborta la compactación sin borrar nada.
  3. Para cada registro en `ledger.heads`, genera su entrada compactada conservando el mismo `id`, `value` (o tombstone con `previous` si fue eliminado), `device` y `time`, y reúne en `parents` los IDs retirados de esa misma clave (excluyendo las cabezas vigentes). Valida todo con `driveValidEntry`.
  4. Divide en lotes con `driveUploadCount` y sube los nuevos archivos (`newIds`) con `driveGenerateId` + `driveUpload`.
  5. **Orden seguro ante cortes de red:** primero guarda `newIds` en `ledger.seen` en IndexedDB; después elimina únicamente `oldIds` en Drive (`DELETE /drive/v3/files/{id}`, tolerando `404`) sin tocar ningún archivo creado concurrentemente; por último retira de `ledger.seen` los `oldIds` efectivamente borrados y guarda el ledger.
- **Transporte (`drive-sync-transport.js`):** se añade `driveDelete(token, id)` usando `driveFetch` con método `DELETE` (tolerando `404`).

## 6. Verificación
- Pruebas automatizadas en `evaluations.test.mjs`, `backup-crypto.test.mjs` y `drive-sync.test.mjs`.
- Ejecución completa de `node --test *.test.mjs` y actualización de `sw.js` (`v38`) y `README.md`.
