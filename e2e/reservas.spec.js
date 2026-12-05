import { expect, test } from '@playwright/test';

const API_URL = (
  process.env.E2E_API_URL ||
  'https://jmworkoutbackend-production.up.railway.app/api'
).replace(/\/$/, '');

const defaultDemoClients = [
  'lucia@gmail.com',
  'erick@gmail.com',
  'maria@gmail.com',
  'carlos@gmail.com',
].map((email) => ({ email, password: '123456' }));

function getDemoClients() {
  const configuredEmail = process.env.E2E_USER_EMAIL;
  if (!configuredEmail) return defaultDemoClients;

  const configuredClient = {
    email: configuredEmail,
    password: process.env.E2E_USER_PASSWORD || '123456',
  };
  return [
    configuredClient,
    ...defaultDemoClients.filter((client) => client.email !== configuredEmail),
  ];
}

function todayInLima() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function login(page, client) {
  await page.goto('/');
  await page.getByRole('link', { name: /Reservar Clase/i }).first().click();
  await expect(page).toHaveURL(/\/cliente\/login\/?$/);
  await page.getByPlaceholder('tu@correo.com').fill(client.email);
  await page.getByPlaceholder('Tu contraseña').fill(client.password);
  await page.getByRole('button', { name: /Ingresar/ }).click();
  await expect(page).toHaveURL(/\/cliente\/home\/?$/, { timeout: 30_000 });
}

async function loginAndFindAvailableFutureClass(page) {
  for (const client of getDemoClients()) {
    await login(page, client);

    const token = await page.evaluate(
      () => sessionStorage.getItem('token') || localStorage.getItem('token')
    );
    expect(token, 'El login debe guardar el token de sesión').toBeTruthy();

    const [classesResponse, reservationsResponse] = await Promise.all([
      page.request.get(`${API_URL}/classes`),
      page.request.get(`${API_URL}/reservations/me`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);

    expect(classesResponse.ok(), 'La API de clases debe responder correctamente').toBeTruthy();
    expect(
      reservationsResponse.ok(),
      'La API debe devolver las reservas del cliente autenticado'
    ).toBeTruthy();

    const [classes, reservations] = await Promise.all([
      classesResponse.json(),
      reservationsResponse.json(),
    ]);
    const reservedDates = new Set(
      reservations
        .filter((reservation) => reservation.estado_reserva === 'ACTIVA')
        .map((reservation) => reservation.fecha_clase)
    );

    const classItem = classes
      .filter(
        (candidate) =>
          candidate.estado === 'ACTIVA' &&
          candidate.fecha > todayInLima() &&
          Number(candidate.cupos_disponibles) > 0 &&
          !reservedDates.has(candidate.fecha)
      )
      .sort(
        (a, b) =>
          a.fecha.localeCompare(b.fecha) || a.hora_inicio.localeCompare(b.hora_inicio)
      )[0];

    if (classItem) return { client, classItem };
  }

  throw new Error(
    'No encontré una clase futura con cupo para las cuentas demo. Revisa las clases disponibles en Railway.'
  );
}

async function openCashPayment(page) {
  const { client, classItem } = await loginAndFindAvailableFutureClass(page);

  await page
    .getByRole('navigation', { name: 'Navegacion principal cliente' })
    .getByRole('button', { name: 'Clases' })
    .click();
  const classHeading = page.getByRole('heading', {
    level: 3,
    name: classItem.nombre_clase,
    exact: true,
  });
  await expect(classHeading).toBeVisible();
  await classHeading.click();

  await page.getByRole('button', { name: 'Reservar ahora' }).click();
  await expect(page.getByRole('heading', { name: 'Selecciona tu espacio' })).toBeVisible();

  await page.getByRole('button', { name: /Espacio .* disponible/i }).first().click();
  const seatDialog = page.getByRole('dialog', { name: 'Confirmar espacio' });
  await expect(seatDialog).toBeVisible();
  await seatDialog.getByRole('button', { name: /Confirmar reserva/ }).click();

  await expect(page).toHaveURL(/\/cliente\/pago\/\d+$/);
  await page.getByRole('button', { name: /Efectivo/ }).first().click();
  await expect(page.getByRole('button', { name: /Pagar con Efectivo/ })).toBeVisible();

  return { client, classItem };
}

function isCreateReservationResponse(response) {
  return response.url().endsWith('/api/reservations') && response.request().method() === 'POST';
}

test('el cliente reserva una clase futura pagando en efectivo', async ({ page }, testInfo) => {
  const { classItem } = await openCashPayment(page);
  const reservationResponse = page.waitForResponse(isCreateReservationResponse);

  await page.getByRole('button', { name: /Pagar con Efectivo/ }).click();

  const response = await reservationResponse;
  expect(response.status()).toBe(201);
  await expect(page).toHaveURL(/\/cliente\/reservas\/\d+$/);
  await expect(page.getByText(classItem.nombre_clase, { exact: true })).toBeVisible();
  await expect(page.getByText('Código', { exact: true })).toBeVisible();
  await expect(page.locator('p.font-mono').first()).toHaveText(/^#[A-Z0-9]+$/i);

  await testInfo.attach('reserva-confirmada', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('la página informa si falla la petición de reserva', async ({ page }, testInfo) => {
  await openCashPayment(page);

  await page.route('**/api/reservations', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Error simulado por Playwright' }),
      });
      return;
    }
    await route.continue();
  });

  const reservationResponse = page.waitForResponse(isCreateReservationResponse);
  await page.getByRole('button', { name: /Pagar con Efectivo/ }).click();

  const response = await reservationResponse;
  expect(response.status()).toBe(503);
  await expect(page.getByText('Error simulado por Playwright', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/cliente\/pago\/\d+$/);

  await testInfo.attach('error-de-reserva-mostrado', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('el cliente realiza un pago real por Yape', async () => {
  test.skip(
    true,
    'El flujo Yape de JMGym es simulado y no se conecta a una pasarela de pago real.'
  );
});
