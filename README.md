# Agenda Digital

Aplicación web que guarda la Agenda en el navegador y permite sincronizarla con Google Drive. Sirve los archivos en la raíz de un origen HTTPS o en `localhost` para desarrollo. La sincronización usa una función de Vercel para iniciar y renovar la sesión de Google.

Los datos de alumnos y familias se guardan en IndexedDB de este navegador. Si activas la sincronización, los cambios se cifran en el navegador antes de enviarse a Drive. Los nuevos respaldos son archivos JSON **cifrados con contraseña**. Los JSON anteriores no están cifrados. Conserva las contraseñas en un gestor y comprueba periódicamente que los archivos puedan restaurarse. Usa datos ficticios en pruebas e incidencias.

Ejecuta las pruebas unitarias con `node --test *.test.mjs` y las pruebas de extremo a extremo en navegador real con `node e2e/smoke.mjs` (sin dependencias externas, usando Chrome DevTools Protocol sobre Edge o Chrome). Cubren cifrado, compactación y conflictos en Drive, validación de respaldos, modo sin conexión, impresión, exportación CSV segura y persistencia en IndexedDB.

## Sincronización con Google Drive

1. En la computadora que ya tiene tu Agenda, abre **Sincronización** y elige **Conectar con Google Drive**. Autoriza la cuenta que usarás en ambas computadoras.
2. Elige **Configurar contraseña**. Asigna un nombre a esta computadora, por ejemplo «Casa», y crea una contraseña de sincronización de al menos 12 caracteres. Espera hasta ver **Drive · Al día**.
3. Abre la misma versión de la Agenda en la segunda computadora. Conecta la misma cuenta de Google, ponle un nombre distinto al equipo y escribe la misma contraseña. Si allí ya hay registros, se combinan por identificador y las versiones que difieran quedan por revisar.
4. Al trabajar sin internet, puedes editar y cerrar la Agenda. Al abrirla con conexión o recuperar la red, se reanuda la sincronización. También puedes elegir **Sincronizar ahora**.
5. Si ambas computadoras cambian un mismo registro antes de intercambiar los cambios, abre **Sincronización → Cambios por revisar**. Compara las versiones y conserva una. La elección se guarda en ese navegador y se envía a la otra computadora al sincronizar. Eliminar un registro también se sincroniza.

El navegador guarda una clave de cifrado no exportable para poder sincronizar al abrir la Agenda. La contraseña de sincronización es independiente de la contraseña de un respaldo. La copia de trabajo permanece en IndexedDB y Drive conserva las revisiones cifradas en el espacio privado de la aplicación; cuando se acumulan muchas revisiones (25 archivos o más) y no hay conflictos ni cambios pendientes, la Agenda compacta automáticamente el historial cifrado conservando la compatibilidad con computadoras que hayan trabajado sin conexión. La elección de un conflicto cambia la versión visible en las dos computadoras. La función de autenticación gestiona la sesión de Google y el navegador intercambia los cambios cifrados directamente con Drive.

### Configurar una prueba con Google

1. Usa un proyecto de prueba de [Google Cloud](https://console.cloud.google.com/). Habilita la Google Drive API, configura el consentimiento OAuth con el alcance `https://www.googleapis.com/auth/drive.appdata` y agrega tu cuenta a los usuarios de prueba si la aplicación OAuth es externa.
2. Crea un cliente OAuth de tipo **Aplicación web**. Registra `http://localhost:3000/api/drive-auth` como URI de redirección autorizada para una prueba local. Para un entorno de vista previa privado, registra la ruta `/api/drive-auth` en su dominio HTTPS estable y usa el mismo proyecto OAuth en ambas computadoras.
3. Usa estas variables en el entorno de desarrollo o en la vista previa.

   | Variable | Valor |
   | --- | --- |
   | `GOOGLE_CLIENT_ID` | ID del cliente OAuth web |
   | `GOOGLE_CLIENT_SECRET` | Secreto del cliente OAuth |
   | `DRIVE_ORIGIN` | `http://localhost:3000` o el origen HTTPS de la vista previa, sin barra final |
   | `DRIVE_SESSION_SECRET` | 32 bytes aleatorios en hexadecimal. Genera el valor con `openssl rand -hex 32` |

4. Para la prueba local ejecuta `npx vercel dev --listen 3000`. Abre `http://localhost:3000` en dos perfiles de navegador. En uno crea un grupo y un alumno ficticios, vincula ambos perfiles y comprueba que el segundo reciba el alumno.
5. Pon los dos perfiles sin conexión, edita las notas del mismo alumno con textos distintos y recarga para verificar que se guardaron. Activa la conexión y vuelve a abrir la Agenda. Comprueba que la sección **Sincronización** muestre las dos notas. Elige una y verifica que aparezca en ambos perfiles. Haz también cambios en registros distintos y confirma que ambos se conservan.

Google emite tokens de renovación que caducan a los siete días para aplicaciones OAuth externas en estado de prueba. En ese caso la Agenda solicita volver a conectar la cuenta y conserva los cambios locales pendientes. [Documentación de OAuth de Google](https://developers.google.com/identity/protocols/oauth2#expiration).

### Activar Drive en producción

Habilita la Google Drive API y registra `https://agenda-digital-osiel.vercel.app/api/drive-auth` como URI de redirección. Configura las mismas cuatro variables en el entorno **Production** de Vercel. Usa `https://agenda-digital-osiel.vercel.app` en `DRIVE_ORIGIN` y un secreto de sesión propio de producción. Vuelve a desplegar después de guardar las variables. Si falta una variable o su formato es incorrecto, la pantalla **Sincronización** indica qué campo revisar.

## Modo sin conexión

El service worker se registra desde `app.js` en `/sw.js` y, por tanto, está pensado para publicar la aplicación en la raíz del dominio. El manifiesto también usa rutas absolutas de raíz. Para alojarla en un subdirectorio habría que adaptar tanto ese registro como el manifiesto; cambiar solamente `sw.js` no basta.

`sw.js` precarga exclusivamente el documento de inicio y los recursos propios indicados en su lista `ASSETS`, resueltos respecto del scope registrado. Solo atiende peticiones GET del mismo origen dentro de ese scope: las navegaciones a la raíz o `index.html` usan la red primero y, si esta falla, muestran la copia sin conexión de `index.html`. Las rutas ajenas, las consultas sobre recursos estáticos y las peticiones a otros orígenes no se interceptan. Los recursos estáticos conocidos usan la caché primero y se guardan únicamente cuando la respuesta de red es válida y propia del origen. No se guardan datos ni respuestas de API.

Al publicar cambios en el shell, incrementa el número de `CACHE_NAME` en `sw.js` para forzar una nueva precarga. Al detectar una versión nueva en espera, la app muestra un aviso discreto con el botón **Actualizar ahora**, guarda cualquier cambio pendiente antes de activar la nueva versión y recarga limpiamente. Al activarse, el worker elimina únicamente cachés antiguas cuyo nombre empieza por `agenda-digital-v`; conserva las cachés de otras aplicaciones. La instalación necesita conexión para descargar todos los recursos iniciales. Para comprobar el modo sin conexión, abre la aplicación con red al menos una vez y luego vuelve a cargar la página sin conexión.

## Concentrados de tareas y actividades

En Tareas, usa **Duplicar** para reutilizar actividades recurrentes (incluso desde periodos cerrados), filtra la lista por título, periodo, área o tipo, y usa «Exportar CSV» o «Imprimir concentrado» para imprimir todos los tipos de actividad o elegir un tipo específico (Tarea, Actividad en clase, Examen, Proyecto, Exposición, Participación u Otro). Se respetan los filtros de periodo y área (campo formativo). Cada campo se imprime en lotes de hasta 15 elementos, ordenados por fecha, con identificadores numéricos que enlazan la tabla con las descripciones. Las celdas muestran la calificación registrada o, si no existe, el estado de entrega. Al marcar una entrega como Incompleta (`I`) sin nota previa se sugiere `5` (o el máximo de la actividad) y el campo permanece editable. Al capturar notas u observaciones puedes avanzar o retroceder entre alumnos con `Enter`, `Shift+Enter`, `↓` y `↑`.

La impresión usa papel carta horizontal. Las descripciones muestran título, fecha e indicaciones en dos columnas (8 y 7 para un lote completo). Se colocan debajo de la tabla cuando caben; de lo contrario, en hojas adicionales. Los grupos grandes continúan en otras hojas con el encabezado de la tabla. Las firmas aparecen únicamente al final del concentrado.

## Inicio y gestión de grupos

En **Inicio**, la tarjeta **Atención oportuna** resume automáticamente a los alumnos en riesgo (calificación menor a la aprobatoria en algún campo o menos de 80 % de asistencia mensual con al menos 3 días evaluables), los cumpleaños de hoy y los próximos 7 días, las incidencias abiertas o en seguimiento y los **Pendientes del grupo** del diario (marcables en un clic); además, cuando tienes varios grupos activos, la tarjeta **Mis grupos** muestra su resumen comparativo con cambio rápido en un clic y la tarjeta **Hoy** ofrece acceso directo a **Nota en diario**. En grupos **Multigrado**, una barra de filtro por grado (`Todos | 1.º | 2.º | ...`) permite concentrarte en un solo grado en Alumnos, Asistencia, Evaluaciones, Tareas, Diario, Cumpleaños y Fichas descriptivas. La tarjeta de respaldo alerta si han pasado más de 15 días sin descargar copia local. La tarjeta **Fechas importantes** carga el calendario escolar SEP según el ciclo del grupo (`sep-calendar.js`) y permite registrar o eliminar fechas personalizadas del grupo que se incluyen en los respaldos y en Drive. Desde **Editar grupo** puedes **Duplicar para nuevo ciclo** (promoviendo opcionalmente a los alumnos activos al siguiente grado), **Archivar grupo**, **Reactivar grupo** o **Eliminar grupo** confirmando con la palabra `ELIMINAR`. En el encabezado cuentas con **Ocultar datos** para difuminar CURP, teléfonos, incidencias y notas del diario al proyectar, en la barra lateral con el selector de **Apariencia** (`Automático / Claro / Oscuro`), y desde cualquier pantalla dispones de atajos de teclado (`Alt+1`–`Alt+9` para cambiar de sección, `/` para enfocar el buscador y `?` o el botón **Atajos (?)** al pie para ver la guía). En **Alumnos**, **Pegar lista** acepta tanto listas simples como tablas de Excel/Hojas de cálculo, y además puedes generar la **Lista de firmas** para juntas de padres y **Exportar CSV** (también disponible en **Incidencias** y **Diario**).

En **Evaluaciones → Concentrado**, el panel **Resumen para Consejo Técnico (CTE)** muestra barras visuales con el porcentaje de aprobados y el promedio por cada campo formativo. La aplicación móvil PWA incluye íconos adaptables (`maskable`) y accesos directos a **Asistencia** y **Tareas**.

## Informe general del alumno

En Alumnos, el botón «Informe general» de cada fila abre una vista con los datos del alumno, calificaciones globales por periodo y campo formativo, asistencia, tareas y evidencias; también puedes capturar **Observaciones por periodo y campo formativo** estructuradas como boleta SEV/SEP (con el banco local sin conexión **Observaciones NEM** por grado `1.º`–`6.º`, proyectos, habilidades y nivel sugerido según calificación en `data/nem-observations/`), elegir si se incluye la **firma de enterado de madre, padre o tutor**, o usar «Imprimir informes del grupo» para generar un único PDF con todos los alumnos. Además, tanto desde **Alumnos** como desde **Incidencias** puedes generar **Citatorios** imprimibles (con opción de 2 tantos en una hoja Carta con talón recortable). Tanto en el informe individual como en el masivo, incluir incidencias o notas del alumno es opcional y viene desmarcado por defecto. Los promedios reutilizan los cálculos de Evaluaciones; los datos pendientes se muestran como guiones. Usa «Imprimir o guardar PDF» para imprimir en carta vertical. El contenido se ajusta automáticamente a una sola hoja por alumno, incluidas las firmas al final del informe.

En **Asistencia → Lista del día**, al registrar una falta justificada (`J`), retardo (`R`) o falta (`F`), puedes añadir un motivo breve opcional (visible también como detalle en **Mes completo**). Además, los días hábiles marcados como suspensión, CTE, registro de calificaciones, receso o vacaciones en el calendario escolar (`sep-calendar.js`) y las fechas personalizadas de categoría **Suspensión** se marcan automáticamente como `S` con su descripción en **Días suspendidos** (agrupando periodos vacacionales y días consecutivos en notas por rango, con opción para editar la descripción o reactivar días específicos). En **Asistencia → Mes completo**, **Evaluaciones → Concentrado**, **Alumnos**, **Tareas**, **Incidencias**, **Diario** y **Fichas descriptivas**, el botón «Exportar CSV» descarga una tabla compatible con Excel (UTF-8 con BOM y protección contra inyección de fórmulas).

Todos los formatos de impresión usan papel Carta con márgenes de 10 mm y un motor compartido de escalado automático en `print.js`: informe del alumno, fichas descriptivas, diario, incidencias, citatorios, lista de firmas y cumpleaños (`printLetterPage()`) en vertical; asistencia, evaluaciones y concentrados de tareas en horizontal. El informe del alumno redistribuye su contenido al ancho imprimible y ajusta su escala para conservar las firmas en una sola hoja.

## Incidencias

La sección Incidencias aparece después de Tareas. Permite registrar alumno, fecha, hora, estado, situaciones, hechos, acciones, acuerdos, testigos y notas de seguimiento. Cada registro recibe un folio consecutivo por grupo al guardar; los folios liberados se reutilizan. Puedes filtrar por alumno y estado, editar, eliminar e imprimir en Carta vertical con firmas de docente, tutor y otros firmantes (un nombre por línea). Las incidencias se almacenan en IndexedDB y se incluyen en los respaldos.

La bitácora impresa de incidencias usa recuadros para datos generales, folio, situaciones, hechos, acciones, acuerdos y firmas. Los nombres de tutor, docente y dirección se leen de la Agenda; los demás firmantes se toman de la incidencia. Ajusta la fuente al espacio disponible y conserva todo el contenido en una hoja Carta.

## Diario docente y pendientes del grupo

La sección **Diario** (ubicada después de Incidencias) funciona como libreta operativa del aula para registrar pendientes marcables, notas diarias de clase, acuerdos de junta de padres, comisiones o roles y materiales o recados. Incluye barra de captura rápida en un renglón, fijado superior, búsqueda, filtros por categoría/estado/grado en grupos multigrado, resumen interactivo en **Inicio → Atención oportuna**, máscara de privacidad en los detalles al proyectar, exportación CSV segura e impresión en hoja Carta vertical mediante `print.js`. Todas las entradas se conservan en IndexedDB, se validan en los respaldos y se sincronizan automáticamente con Google Drive.

## Fichas descriptivas

La sección **Fichas descriptivas** (ubicada después de Cumpleaños, `Alt+9`) genera automáticamente las fichas descriptivas de cada estudiante integrando sus calificaciones por Campo Formativo, asistencia, cumplimiento de tareas, observaciones registradas por periodo y el banco offline **Observaciones NEM**. Incluye vista previa en formato de ficha escolar (estilo **Guinda institucional** o **Color de mi Agenda**), autocompletado masivo respetando fichas editadas manualmente, edición directa por sección (**Fortalezas**, **Áreas de oportunidad**, **Aprendizajes por fortalecer y seguimiento por campo formativo**, **Recomendaciones generales: En el aula / En casa**), firma de docente, madre/padre o tutor (y opción **Vo. Bo. Dirección**), exportación CSV e impresión individual o grupal en PDF tamaño Carta ajustado a una página por alumno mediante `print.js`.

Evaluaciones → Resultados es una vista de consulta sin captura manual de calificaciones. La asistencia y las actividades calificadas vinculadas a criterios actualizan sus resultados automáticamente. Para evaluar exámenes, registra una actividad de tipo Examen en Tareas y vincúlala al criterio correspondiente. Las notas anteriores se conservan.

La revisión de seguridad y sus límites se documentan en [SECURITY_REVIEW.md](SECURITY_REVIEW.md). Las respuestas de Vercel incluyen CSP estricta y cabecera `Strict-Transport-Security`, y los respaldos con claves reservadas, identificadores inseguros o metadatos malformados se rechazan antes de restaurar.

## Respaldos cifrados

«Descargar respaldo» pide una contraseña de al menos 12 caracteres y su confirmación. El nombre del archivo es `Respaldo-agenda-AAAA-MM-DD.json`, con la fecha local de descarga. Se cifra localmente con AES-256-GCM y PBKDF2-SHA256 (600 000 iteraciones), con sal e IV aleatorios por archivo. La contraseña no se guarda, no se transmite y no puede recuperarse.

Para restaurar, selecciona el archivo y escribe su contraseña. Tras autenticar y validar el contenido, se muestra la cantidad de grupos y alumnos y se pide confirmar el reemplazo. Si solo quieres revisar la integridad de una copia sin sobrescribir tus datos, utiliza **Verificar respaldo** (en **Respaldos y sincronización** también puedes consultar el uso aproximado de almacenamiento en el navegador). Una contraseña incorrecta o un archivo alterado no reemplaza los datos. También se pueden importar JSON antiguos sin cifrar. El límite de datos es 20 MB; el archivo cifrado admite hasta 28 MB por la codificación. El cifrado requiere HTTPS o localhost y Web Crypto. Los datos de IndexedDB continúan sin cifrado, y al desconectar **Google Drive** se revoca el token en los servidores de Google.
