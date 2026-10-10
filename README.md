# Agenda Digital

Aplicación estática sin servidor ni sincronización. Publica los archivos en la raíz de un origen HTTPS (por ejemplo Vercel), o sirve la carpeta localmente durante el desarrollo. No uses `file://`: IndexedDB y service workers requieren un origen adecuado.

Los datos de alumnos y familias se guardan en IndexedDB de este navegador. Un respaldo descargado es JSON **sin cifrar**: guárdalo bajo acceso restringido y comprueba periódicamente que puede restaurarse. No incluyas datos reales de alumnos en pruebas o incidencias.

Para ejecutar las pruebas de regresión con Node.js: `node --test backup.test.mjs sw.test.mjs`. Verifican rechazo de identificadores peligrosos al importar y la política de caché/offline; no reemplazan pruebas reales de teclado, instalación, actualización y restauración en navegador.

## Modo sin conexión

El service worker se registra desde `app.js` en `/sw.js` y, por tanto, está pensado para publicar la aplicación en la raíz del dominio. El manifiesto también usa rutas absolutas de raíz. Para alojarla en un subdirectorio habría que adaptar tanto ese registro como el manifiesto; cambiar solamente `sw.js` no basta.

`sw.js` precarga exclusivamente el documento de inicio y los recursos propios indicados en su lista `ASSETS`, resueltos respecto del scope registrado. Solo atiende peticiones GET del mismo origen dentro de ese scope: las navegaciones a la raíz o `index.html` usan la red primero y, si esta falla, muestran la copia sin conexión de `index.html`. Las rutas ajenas, las consultas sobre recursos estáticos y las peticiones a otros orígenes no se interceptan. Los recursos estáticos conocidos usan la caché primero y se guardan únicamente cuando la respuesta de red es válida y propia del origen. No se guardan datos ni respuestas de API.

Al publicar cambios en el shell, incrementa el número de `CACHE_NAME` en `sw.js` para forzar una nueva precarga. Al activar la nueva versión, el worker elimina únicamente cachés antiguas cuyo nombre empieza por `agenda-digital-v`; conserva las cachés de otras aplicaciones. La instalación necesita conexión para descargar todos los recursos iniciales. Para comprobar el modo sin conexión, abre la aplicación con red al menos una vez y luego vuelve a cargar la página sin conexión.
