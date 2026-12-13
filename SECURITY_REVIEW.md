# Revisión de seguridad — Actualizada el 12 de diciembre de 2026

La revisión original (11 de octubre de 2026) abarca la aplicación estática, IndexedDB, los respaldos, la generación de HTML y documentos de impresión, el service worker y las cabeceras de Vercel. La sincronización añadida posteriormente cifra los registros en el navegador con AES-256-GCM y deriva la clave con PBKDF2-SHA256. La función de Vercel intercambia credenciales OAuth y usa una cookie de sesión cifrada y HttpOnly. Google Drive recibe los cambios cifrados en el espacio privado de la aplicación (`compactación v1` con conservación de tombstones para clientes sin conexión). [Configuración y pruebas de la integración](README.md#sincronización-con-google-drive).

## Hallazgos corregidos y controles incorporados

- **Inyección de HTML en Inicio y módulos posteriores (riesgo alto para la integridad de la interfaz).** El nombre de la escuela y campos de grupo se concatenaban sin escapar. `pageHeading`, `empty`, alertas de Inicio, calendario personalizado, lista de firmas, resúmenes CTE e informes generales escapan títulos, textos y atributos.
- **Identificadores y claves reservadas en respaldos (riesgo de integridad).** `__proto__`, `constructor`, `prototype`, identificadores vacíos o con caracteres de ruptura HTML/selector se rechazan en `validateBackupIds` y `validateBackup` (incluidos `archived` y `customEvents`).
- **Respaldos malformados y seguimiento local (riesgo de disponibilidad).** Tipos de alumnos, fechas, eventos personalizados y cierres se validan antes de restaurar; la profundidad de objetos se limita a 64 niveles. El respaldo cifrado registra `lastBackupDate` únicamente de forma local en IndexedDB sin incluirlo en el archivo ni en Drive.
- **Confirmaciones explícitas y diálogos accesibles.** La reapertura de periodos cerrados exige escribir `REABRIR` (sin contraseñas fijas en código) y la eliminación permanente de grupos exige escribir `ELIMINAR`. Los `confirm()` nativos se sustituyeron por `#confirm-dialog` accesible.
- **Protección en exportación CSV y proyección.** Las exportaciones CSV (`export-csv.js`) anteponen `'` ante fórmulas (`=`, `+`, `-`, `@`, tabulador, retorno de carro). El encabezado ofrece **Ocultar datos** (`data-privacy="true"`) durante la sesión para difuminar CURP, teléfonos e incidencias al proyectar en pantalla.

## Refuerzo de cabeceras

La CSP incorpora `form-action 'self'`, `worker-src 'self'` y `frame-src 'self'`. Se añaden `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY` y una `Permissions-Policy` que deshabilita cámara, micrófono y geolocalización. Se conserva CSS inline porque los formatos y mediciones de impresión lo necesitan.

## Validación y límites

- 111 pruebas unitarias automatizadas (`node --test *.test.mjs`) que cubren cifrado, compactación, conflictos y revocación OAuth real en Drive, validación y verificación no destructiva de respaldos (incluidas `periodObservations`, `note` en asistencia y entradas del `Diario docente`), filtro multigrado, escapes HTML, exportación CSV segura, motor único de impresión, calendario escolar, citatorios, preferencias UI y atajos de teclado, accesos directos PWA y caché del Service Worker (`v46`).
- Pruebas E2E en navegador real (`node e2e/smoke.mjs` vía Chrome DevTools Protocol): creación y persistencia real en IndexedDB tras recargar, registro de Service Worker, modo privacidad y modo oscuro, impresión unificada y diálogo de confirmación sin errores de consola ni CSP.
- El service worker (`sw.js`) solo precarga y atiende recursos propios y conocidos; no guarda registros de alumnos en Cache Storage. IndexedDB sigue siendo el almacenamiento local de datos personales y `localStorage` almacena únicamente la preferencia visual `agenda-color-mode`.
- Los datos de IndexedDB y los respaldos JSON antiguos **no están cifrados**. Los nuevos respaldos incorporan cifrado local con contraseña (AES-256-GCM/PBKDF2-SHA256), autenticación de contenido y parámetros acotados; el usuario debe conservar su contraseña. La aplicación no proporciona control de acceso local: cualquier persona con acceso al perfil del navegador puede leer sus datos. Proteger el dispositivo y los respaldos sigue siendo necesario; esto no se resuelve con cabeceras HTTP.
- Esta revisión no sustituye una auditoría o prueba de penetración externa del dominio público ni cubre extensiones del navegador o seguridad física del dispositivo. No se usaron datos reales de alumnos en las pruebas.
