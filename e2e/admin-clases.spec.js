import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'America/Lima' });

test('el administrador clasifica como anterior una clase de hoy cuyo horario ya pasó', async ({ page }) => {
  const today = '2026-12-05';

  await page.clock.setFixedTime(new Date(`${today}T12:00:00-05:00`));
  await page.addInitScript(() => {
    sessionStorage.setItem('token', 'playwright-admin-read-only');
    sessionStorage.setItem(
      'user',
      JSON.stringify({ id: 1, name: 'Admin Playwright', role: 'admin' })
    );
  });

  await page.route('**/api/classes', (route) =>
    route.fulfill({
      json: [
        {
          id_clase: 7001,
          nombre_clase: 'Clase de hoy que ya terminó',
          instructor_nombre: 'Instructor de prueba',
          id_instructor: 77,
          hora_inicio: '08:00:00',
          hora_fin: '09:00:00',
          duracion_minutos: 60,
          intensidad: 'MEDIA',
          cupos_totales: 12,
          cupos_disponibles: 12,
          descripcion: 'Clase para validar el agrupamiento de horarios',
          reglas_vestimenta: '',
          fecha: today,
          estado: 'ACTIVA',
          precio: 0,
          id_genero: 1,
        },
        {
          id_clase: 7002,
          nombre_clase: 'Clase de hoy que aún no empieza',
          instructor_nombre: 'Instructor de prueba',
          id_instructor: 77,
          hora_inicio: '18:00:00',
          hora_fin: '19:00:00',
          duracion_minutos: 60,
          intensidad: 'MEDIA',
          cupos_totales: 12,
          cupos_disponibles: 12,
          descripcion: 'Clase para validar el agrupamiento de horarios',
          reglas_vestimenta: '',
          fecha: today,
          estado: 'ACTIVA',
          precio: 0,
          id_genero: 1,
        },
      ],
    })
  );

  await page.route('**/api/reservations', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/instructors', (route) => route.fulfill({ json: [] }));

  await page.goto('/admin/clases');

  const pastClasses = page.getByRole('heading', { name: 'Clases anteriores' }).locator('..');
  const upcomingClasses = page.getByRole('heading', { name: 'Próximas clases' }).locator('..');

  await expect(
    pastClasses.getByRole('row', { name: /Clase de hoy que ya terminó/ })
  ).toBeVisible();
  await expect(
    upcomingClasses.getByRole('row', { name: /Clase de hoy que aún no empieza/ })
  ).toBeVisible();
  await expect(
    upcomingClasses.getByRole('row', { name: /Clase de hoy que ya terminó/ })
  ).toHaveCount(0);
});
