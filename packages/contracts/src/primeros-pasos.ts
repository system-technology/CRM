/**
 * Primeros pasos del asistente de bienvenida (ADR-0030 F5).
 *
 * Responde, para la agencia activa de la sesión, si ya tiene:
 * - marca: nombre comercial definido
 * - catálogo: al menos un producto activo
 * - equipo: más de un miembro activo
 * - whatsapp: un canal de WhatsApp activo
 *
 * Cada campo es `hecho: boolean`. El asistente de bienvenida usa esto para saber qué pasos
 * quedan pendientes; no guarda estado, solo lee de la base.
 */

import { z } from 'zod';

export const PasoHecho = z.object({
  hecho: z.boolean(),
});

export type PasoHecho = z.infer<typeof PasoHecho>;

export const PrimerosPasos = z.object({
  marca: PasoHecho,
  catalogo: PasoHecho,
  equipo: PasoHecho,
  whatsapp: PasoHecho,
});

export type PrimerosPasos = z.infer<typeof PrimerosPasos>;
