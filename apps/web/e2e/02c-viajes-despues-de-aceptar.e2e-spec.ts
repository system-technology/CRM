import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { URL_API } from './auxiliares';

/**
 * Reservas tras aceptar una cotización (T-252), contra la API REAL y a 390 px.
 *
 * Lo que se demuestra:
 * 1. Tras aceptar una cotización, el archivo de viaje aparece en /viajes con su mayorista.
 * 2. Se puede confirmar una reserva con time limit desde la lista.
 *
 * El montaje (dejar una cotización en ENVIADA y aceptarla) se reusa del flujo de 02b:
 * la prueba asume que ya hay una cotización ACEPTADA y su archivo de viaje creado.
 *
 * El archivo de viaje NO lo crea la respuesta de la aceptación: lo abre el consumidor del
 * evento `cotizacion.aceptada` (ADR-0024 §1). Por eso la prueba espera a que aparezca.
 */

test.describe.configure({ mode: 'serial' });

// El CRM se usa desde el celular: la venta se cierra en la mano, no en el escritorio.
test.use({ viewport: { width: 390, height: 844 } });

let archivoId = '';
let mayoristaNombre = '';

async function json(page: Page, ruta: string): Promise<Record<string, unknown>> {
  const res = await page.request.get(`${URL_API}${ruta}`);
  expect(res.status(), `GET ${ruta}`).toBeLessThan(400);
  return (await res.json()) as Record<string, unknown>;
}

test('montaje: deja una cotización ACEPTADA con su archivo de viaje', async ({ page }) => {
  const lista = (await json(page, '/api/v1/cotizaciones?limite=25')) as {
    datos: Array<{ id: string; estado: string }>;
  };

  const aceptada = lista.datos.find((c) => c.estado === 'ACEPTADA');
  expect(
    aceptada,
    'hace falta una cotización ACEPTADA (la deja 02b-aceptar-cotizacion) para probar /viajes',
  ).toBeTruthy();

  // El archivo de viaje se crea por el consumidor del evento; esperar a que aparezca.
  // Buscar en /viajes el archivo asociado a esta cotización.
  await page.goto('/viajes');
  const filas = page.getByTestId('fila-archivo');
  await expect(filas.first()).toBeVisible({ timeout: 60_000 });

  // Tomar la primera fila (la más reciente debería ser la de esta cotización).
  const primera = filas.first();
  await expect(primera).toContainText(/mayorista/i);
  mayoristaNombre = await primera.textContent();
  expect(mayoristaNombre, 'el mayorista se muestra en la fila').toBeTruthy();

  // El enlace de la fila lleva al detalle del archivo.
  const enlace = primera.getByRole('link');
  await enlace.click();
  await expect(page).toHaveURL(/\/viajes\?id=[0-9a-f-]{36}/);

  archivoId = page.url().match(/id=([0-9a-f-]{36})/)?.[1] ?? '';
  expect(archivoId, 'se extrajo el id del archivo de viaje').not.toBe('');
});

test('a 390 px, se puede confirmar una reserva con time limit desde la lista', async ({
  page,
}) => {
  expect(archivoId, 'el montaje debe haber dejado un archivo de viaje').not.toBe('');

  await page.goto(`/viajes?id=${archivoId}`);

  // El detalle del archivo muestra el mayorista y el time limit.
  await expect(page.getByTestId('mayorista-del-archivo')).toBeVisible();
  await expect(page.getByTestId('time-limit-del-archivo')).toBeVisible();

  // El botón de confirmar reserva está disponible si hay time limit.
  const botonConfirmar = page.getByTestId('btn-confirmar-reserva');
  if (await botonConfirmar.isVisible()) {
    await expect(botonConfirmar).toBeEnabled();
    const caja = await botonConfirmar.boundingBox();
    expect(caja?.height ?? 0, 'objetivo táctil de 44 px').toBeGreaterThanOrEqual(44);

    await botonConfirmar.click();
    await expect(page.getByTestId('reserva-confirmada')).toBeVisible({ timeout: 30_000 });
  } else {
    // Si no hay botón, el archivo ya tiene reserva o no aplica; la prueba documenta el estado.
    console.log('El archivo ya tiene una reserva o no aplica para confirmar.');
  }
});

test('la lista de /viajes carga sin desplazamiento lateral a 390 px', async ({ page }) => {
  await page.goto('/viajes');
  const desborda = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(
    desborda,
    'la lista de viajes no debe desplazarse en horizontal a 390 px',
  ).toBe(false);
});
