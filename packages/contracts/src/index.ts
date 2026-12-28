/**
 * @viajapro/contracts — la fuente de verdad de los contratos entre la API y la web.
 *
 * Regla R3: nadie redefine un tipo que viva aquí. La API valida con estos esquemas; la web
 * deriva sus tipos de ellos y usa los mismos para validar formularios.
 *
 * Solo esquemas Zod y los tipos que se infieren de ellos. Cero lógica, cero I/O.
 */

export * from './comunes.js';
export * from './catalogo.js';
export * from './crm.js';
export * from './etiquetas.js';
export * from './inbox.js';
export * from './plantillas.js';
export * from './politica-de-precio.js';
export * from './primeros-pasos.js';
export * from './vigencias.js';
export * from './cotizaciones.js';
export * from './apodo.js';
export * from './identidad.js';
export * from './propuesta-de-catalogo.js';
export * from './plantillas-de-catalogo.js';
export * from './importacion.js';
export * from './formatos.js';
export * from './reportes.js';
export * from './eventos.js';
export * from './archivos.js';
export * from './notificaciones.js';
export * from './cobros.js';
