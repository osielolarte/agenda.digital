# Agenda Digital

Aplicación estática sin servidor ni sincronización. Publica los archivos en la raíz de un origen HTTPS (por ejemplo Vercel), o sirve la carpeta localmente durante el desarrollo. No uses `file://`: IndexedDB y service workers requieren un origen adecuado.

Los datos de alumnos y familias se guardan en IndexedDB de este navegador. Los nuevos respaldos son archivos JSON **cifrados con contraseña**. Los JSON anteriores no están cifrados. Conserva la contraseña en un gestor y comprueba periódicamente que los archivos pueden restaurarse. No incluyas datos reales de alumnos en pruebas o incidencias.

Para ejecutar las pruebas de regresión con Node.js: `node --test *.test.mjs`. Verifican rechazo de identificadores peligrosos al importar, la política de caché/offline y la agrupación y contenido de los concentrados de tareas; no reemplazan pruebas reales de teclado, instalación, actualización y restauración en navegador.

## Modo sin conexión

El service worker se registra desde `app.js` en `/sw.js` y, por tanto, está pensado para publicar la aplicación en la raíz del dominio. El manifiesto también usa rutas absolutas de raíz. Para alojarla en un subdirectorio habría que adaptar tanto ese registro como el manifiesto; cambiar solamente `sw.js` no basta.

`sw.js` precarga exclusivamente el documento de inicio y los recursos propios indicados en su lista `ASSETS`, resueltos respecto del scope registrado. Solo atiende peticiones GET del mismo origen dentro de ese scope: las navegaciones a la raíz o `index.html` usan la red primero y, si esta falla, muestran la copia sin conexión de `index.html`. Las rutas ajenas, las consultas sobre recursos estáticos y las peticiones a otros orígenes no se interceptan. Los recursos estáticos conocidos usan la caché primero y se guardan únicamente cuando la respuesta de red es válida y propia del origen. No se guardan datos ni respuestas de API.

Al publicar cambios en el shell, incrementa el número de `CACHE_NAME` en `sw.js` para forzar una nueva precarga. Al activar la nueva versión, el worker elimina únicamente cachés antiguas cuyo nombre empieza por `agenda-digital-v`; conserva las cachés de otras aplicaciones. La instalación necesita conexión para descargar todos los recursos iniciales. Para comprobar el modo sin conexión, abre la aplicación con red al menos una vez y luego vuelve a cargar la página sin conexión.

## Concentrados de tareas y actividades

En Tareas, usa «Imprimir actividades en clase» o «Imprimir tareas» para generar cada concentrado por separado. Se respetan los filtros de periodo y área (campo formativo). Cada campo se imprime en lotes de hasta 15 elementos, ordenados por fecha, con identificadores numéricos que enlazan la tabla con las descripciones. Las celdas muestran la calificación registrada o, si no existe, el estado de entrega.

La impresión usa papel carta horizontal. Las descripciones muestran título, fecha e indicaciones en dos columnas (8 y 7 para un lote completo). Se colocan debajo de la tabla cuando caben; de lo contrario, en hojas adicionales. Los grupos grandes continúan en otras hojas con el encabezado de la tabla. Las firmas aparecen únicamente al final del concentrado.

## Informe general del alumno

En Alumnos, el botón «Informe general» de cada fila abre una vista con los datos del alumno, calificaciones globales por periodo y campo formativo, asistencia, tareas y evidencias. Los promedios reutilizan los cálculos de Evaluaciones; los datos pendientes se muestran como guiones. Usa «Imprimir o guardar PDF» para imprimir en carta vertical. El contenido se ajusta automáticamente a una sola hoja, incluidas las firmas al final del informe.

Todos los formatos de impresión usan papel Carta con márgenes de 10 mm: informe del alumno y cumpleaños en vertical; asistencia, evaluaciones y concentrados de tareas en horizontal. El informe del alumno redistribuye su contenido al ancho imprimible y ajusta su escala para conservar las firmas en una sola hoja.

## Incidencias

La sección Incidencias aparece después de Tareas. Permite registrar alumno, fecha, hora, estado, situaciones, hechos, acciones, acuerdos, testigos y notas de seguimiento. Cada registro recibe un folio consecutivo por grupo al guardar; los folios liberados se reutilizan. Puedes filtrar por alumno y estado, editar, eliminar e imprimir en Carta vertical con firmas de docente, tutor y otros firmantes (un nombre por línea). Las incidencias se almacenan en IndexedDB y se incluyen en los respaldos.

La bitácora impresa de incidencias usa recuadros para datos generales, folio, situaciones, hechos, acciones, acuerdos y firmas. Los nombres de tutor, docente y dirección se leen de la Agenda; los demás firmantes se toman de la incidencia. Ajusta la fuente al espacio disponible y conserva todo el contenido en una hoja Carta.

Evaluaciones → Resultados es una vista de consulta sin captura manual de calificaciones. La asistencia y las actividades calificadas vinculadas a criterios actualizan sus resultados automáticamente. Para evaluar exámenes, registra una actividad de tipo Examen en Tareas y vincúlala al criterio correspondiente. Las notas anteriores se conservan.

La revisión de seguridad y sus límites se documentan en [SECURITY_REVIEW.md](SECURITY_REVIEW.md). Los respaldos con claves reservadas, identificadores inseguros o metadatos malformados se rechazan antes de restaurar.

## Respaldos cifrados

«Descargar respaldo» pide una contraseña de al menos 12 caracteres y su confirmación. El nombre del archivo es `Respaldo-agenda-AAAA-MM-DD.json`, con la fecha local de descarga. Se cifra localmente con AES-256-GCM y PBKDF2-SHA256 (600 000 iteraciones), con sal e IV aleatorios por archivo. La contraseña no se guarda, no se transmite y no puede recuperarse.

Para restaurar, selecciona el archivo y escribe su contraseña. Tras autenticar y validar el contenido, se muestra la cantidad de grupos y alumnos y se pide confirmar el reemplazo. Una contraseña incorrecta o un archivo alterado no reemplaza los datos. También se pueden importar JSON antiguos sin cifrar. El límite de datos es 20 MB; el archivo cifrado admite hasta 28 MB por la codificación. El cifrado requiere HTTPS o localhost y Web Crypto. Los datos de IndexedDB continúan sin cifrado.
