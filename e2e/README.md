# Pruebas E2E con Playwright

Estas pruebas abren el frontend público de Vercel y se conectan al backend de Railway.
Playwright ejecuta Chromium en la computadora desde la que se lanza el comando.

## Preparación

Desde la carpeta del frontend, instala el navegador una vez:

```powershell
npx playwright install chromium
```

## Ejecutar

```powershell
npm run test:e2e
npm run test:e2e:report
```

La configuración usa `https://jm-workout-front.vercel.app` y el backend de Railway.
Se pueden cambiar con `PLAYWRIGHT_BASE_URL` y `E2E_API_URL`. Para usar otro cliente,
define `E2E_USER_EMAIL` y `E2E_USER_PASSWORD`; las cuentas demo del seed son el respaldo.

El escenario exitoso crea una reserva demo con efectivo en Railway. El escenario de error
intercepta la petición de reserva y simula una respuesta HTTP 503, sin crear una reserva.
Las pruebas buscan una clase futura con cupo que ese cliente todavía no tenga reservada.

El reporte HTML queda en `playwright-report`; las capturas se adjuntan al reporte y los
archivos temporales de Playwright quedan en `test-results`.
