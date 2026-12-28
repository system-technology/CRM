'use client';

import React, { createContext, useCallback, useContext, useMemo } from 'react';

/**
 * Contexto que permite a una página de detalle anular el título de documento
 * derivado de la tabla de navegación (ADR-0032 §3, N8 del diagnóstico T-618).
 *
 * `MarcoDeTrabajo` mantiene el estado del título personalizado y lo expone
 * a través de este contexto. Las pantallas de detalle
 * (`/bandeja/[id]`, `/cotizaciones/[id]`, `/contactos/[id]`) llaman a
 * `establecerTitulo` para poner el nombre propio del contacto, cotización o
 * archivo de viaje en lugar del genérico «Conversaciones · ViajaPro».
 */
export interface TituloDocumentoContexto {
  /** Establece un título personalizado. Si se pasa el mismo valor, no hay re-render. */
  establecerTitulo: (titulo: string) => void;
  /** Lee el título personalizado establecido por una página hija, o null. */
  leerTituloPersonalizado: () => string | null;
}

const Contexto = createContext<TituloDocumentoContexto | null>(null);

/**
 * Proveedor del título de documento. Recibe el valor actual y el callback
 * para cambiarlo desde el componente padre (`MarcoDeTrabajo`).
 */
export function TituloDocumentoProvider({
  children,
  valor,
  onEstablecerTitulo,
}: {
  children: React.ReactNode;
  valor: string | null;
  onEstablecerTitulo: (nuevo: string) => void;
}) {
  const establecerTitulo = useCallback(
    (nuevo: string) => onEstablecerTitulo(nuevo),
    [onEstablecerTitulo],
  );

  const contexto = useMemo<TituloDocumentoContexto>(
    () => ({
      establecerTitulo,
      leerTituloPersonalizado: () => valor,
    }),
    [establecerTitulo, valor],
  );

  return <Contexto.Provider value={contexto}>{children}</Contexto.Provider>;
}

/**
 * Hook para que una página de detalle establezca su propio título de documento.
 * Si no hay `TituloDocumentoProvider` (p. ej. en pruebas unitarias), es un no-op.
 */
export function useEstablecerTituloDocumento(): TituloDocumentoContexto {
  const ctx = useContext(Contexto);
  if (!ctx) {
    return {
      establecerTitulo: () => undefined,
      leerTituloPersonalizado: () => null,
    };
  }
  return ctx;
}
