# Diseño · Bloque 5 (5A + 5B + 5C)

**Fecha:** 2026-12-06  
**Rama:** `feat/bloque-5`

## Alcance

### Bloque 5A · Productividad docente y ciclo escolar
1. **Lista de firmas para juntas de padres y CSV en Alumnos e Incidencias:** hoja Carta vertical imprimible vía `print.js` (`#`, `Alumno`, `Madre/padre/tutor`, `Teléfono` opcional y columna de `Firma`), más exportación CSV UTF-8/BOM segura en `Alumnos` y en `Incidencias` respetando los filtros activos.
2. **Duplicar grupo / Promover al siguiente ciclo:** acción en *Editar grupo* que sugiere el siguiente ciclo escolar y el siguiente grado (tope `6.º`), copia configuración escolar y estructura de evaluación sin cierres ni calificaciones anteriores, y permite copiar opcionalmente a los alumnos activos.
3. **Recordatorio inteligente de respaldo vencido:** en *Inicio*, resalta visualmente la tarjeta de respaldo cuando nunca se ha descargado copia local o han pasado más de 15 días (`backup-overdue`), indicando días transcurridos y estado de Google Drive.
4. **Resumen visual para CTE:** en *Evaluaciones → Concentrado*, barras CSS horizontales sin dependencias externas con porcentaje de aprobados, en seguimiento y promedio por campo formativo.
5. **Modo privacidad al proyectar:** interruptor rápido en el encabezado (`data-privacy="true"` solo en memoria de sesión) que difumina en pantalla CURP, teléfonos de tutores y descripción de incidencias sin afectar datos ni impresiones.

### Bloque 5B · Comodidad, móvil y accesibilidad
6. **Modo oscuro opcional (`Automático / Claro / Oscuro`):** selector persistido en `localStorage` compatible con temas `blue` y `plum`, aplicado únicamente en `@media screen` para mantener `@media print` intacto.
7. **Diálogo propio (`#confirm-dialog`):** reemplazo accesible de las 14 llamadas directas a `window.confirm()`, separado de `#dialog` para soportar confirmaciones dentro de otros modales.
8. **Pulido PWA móvil:** íconos `maskable` (`192` y `512`), accesos directos (`shortcuts`) en `manifest.json` a Asistencia y Tareas mediante `?section=` y caché offline actualizada.

### Bloque 5C · Calidad, CI y E2E real
9. **Smoke test E2E en navegador real (`e2e/smoke.mjs`):** servidor Node HTTP + Chrome DevTools Protocol sobre WebSocket integrado sin añadir dependencias externas.
10. **CI automático en GitHub Actions (`.github/workflows/test.yml`):** ejecuta pruebas unitarias y smoke test E2E en cada `push` y `pull_request`.
11. **Documentación sincronizada:** actualización de `SECURITY_REVIEW.md` y `README.md`.
