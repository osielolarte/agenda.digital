# Revisión de seguridad — 11 de octubre de 2026

La revisión original abarca la aplicación estática, IndexedDB, los respaldos, la generación de HTML y documentos de impresión, el service worker y las cabeceras de Vercel. La sincronización añadida posteriormente cifra los registros en el navegador con AES-256-GCM y deriva la clave con PBKDF2-SHA256. La función de Vercel intercambia credenciales OAuth y usa una cookie de sesión cifrada y HttpOnly. Google Drive recibe los cambios cifrados en el espacio privado de la aplicación. [Configuración y pruebas de la integración](README.md#sincronización-con-google-drive).

## Hallazgos corregidos

- **Inyección de HTML en Inicio (riesgo alto para la integridad de la interfaz).** El nombre de la escuela se concatenaba en el subtítulo de `pageHeading` sin escapar. Un nombre con etiquetas se convertía en elementos HTML. La CSP configurada bloquea eventos inline, pero no evita alterar la interfaz. `pageHeading` y `empty` ahora escapan títulos y subtítulos. Se reprodujo el problema en Chromium y se verificó la corrección con contenido hostil en todas las secciones y en el informe del alumno.
- **Identificadores y claves reservadas en respaldos (riesgo de integridad).** Los identificadores `__proto__`, `constructor` y `prototype` y las claves con esos nombres se aceptaban antes. Las calificaciones y entregas usan diccionarios indexados por identificador; estos nombres pueden interferir con propiedades heredadas. Se rechazan al validar, igual que los identificadores con barras invertidas que rompen selectores. No se demostró ejecución de código ni contaminación global del prototipo.
- **Respaldos malformados (riesgo de disponibilidad).** Fechas de tareas y metadatos de alumnos podían tener tipos incompatibles con los métodos usados por la interfaz. Se validan antes de restaurar. La profundidad de objetos se limita a 64 niveles para evitar desbordamientos de recursión. No se sobrescriben datos si falla la validación de una importación.

## Refuerzo de cabeceras

La CSP incorpora `form-action 'self'`, `worker-src 'self'` y `frame-src 'self'`. Se añaden `X-Frame-Options: DENY` y una Permissions-Policy que deshabilita cámara, micrófono y geolocalización. Se conserva CSS inline porque los formatos y mediciones de impresión lo necesitan. Las cabeceras se probaron mediante respuestas locales de navegador; no se verificó su propagación al despliegue público.

## Validación y límites

- 18 pruebas existentes y nuevas aprobadas, incluidas entradas HTML, claves reservadas, tipos inválidos, profundidad, firmas y caché.
- Chromium: creación/edición/persistencia/restaurabilidad de incidencias, impresión con CSP configurada y contenido hostil en todas las secciones. El contenido se muestra como texto y no crea etiquetas inyectadas.
- El service worker solo atiende recursos propios y conocidos; no guarda registros de alumnos en Cache Storage. IndexedDB sigue siendo el almacenamiento de datos personales.
- Los datos de IndexedDB y los respaldos JSON antiguos **no están cifrados**. Los nuevos respaldos incorporan cifrado local con contraseña (AES-256-GCM/PBKDF2-SHA256), autenticación de contenido y parámetros acotados; el usuario debe conservar su contraseña. La aplicación no proporciona control de acceso: cualquier persona con acceso al perfil del navegador puede leer sus datos. Proteger el dispositivo y los respaldos sigue siendo necesario; esto no se resuelve con cabeceras HTTP.
- Esta revisión no certifica ausencia de vulnerabilidades. No incluye prueba de penetración del dominio público, configuración de cuentas/Vercel, extensiones del navegador ni seguridad física del dispositivo. No se usaron datos reales de alumnos.
