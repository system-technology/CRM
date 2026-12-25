'use client';

import { AvisoSoloLocal } from '../../../components/comun/aviso-solo-local';
import { useModoDemo } from '../../../lib/modo-demo';
import { usePermisos } from '../../../lib/permisos';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { EnlaceAConversacion } from '../../../components/comun/enlace-a-conversacion';
import { terminoDeBusquedaDelContacto } from '../../../lib/enlaces-viaje-logica';
import { type ContactoDeLista } from '@viajapro/contracts';
import {
  Users,
  Search,
  Filter,
  MessageSquare,
  ShieldCheck,
  Tag,
  ChevronRight,
  UserCheck,
  Download,
} from 'lucide-react';
import { exportarContactosCSV, descargarArchivoCSV } from '../../../lib/exportar-csv';
import { DistintivoDatosDemo } from '../../../components/comun/distintivo-datos-demo';
import {
  EsqueletoTabla,
  AvisoErrorAccionable,
  AvisoVacio,
} from '../../../components/comun/esqueletos';
import { obtenerClaseEscalonada } from '../../../components/comun/animaciones';
import { formatearErrorAmigable } from '../../../lib/estados-ui-logica';
import { construirMensajeErrorAccionable } from '../../../lib/estados-ui-logica';
import { FichaDetalleContacto } from '../../../components/contactos/ficha-detalle-contacto';
import { obtenerMockPaginaContactos } from '../../../lib/mock-contactos';
import { listarContactos } from '../../../lib/crm-api';
import { formatearFecha } from '../../../lib/formato';
import {
  filtrarContactos,
  formatearTelefonoVisual,
  obtenerEtiquetasDisponibles,
} from '../../../lib/contactos-logica';
import { generarColorAvatar, obtenerIniciales } from '../../../lib/bandeja-logica';
import {
  useFiltrosPersistidos,
  CLAVE_FILTROS_CONTACTOS,
  FILTROS_CONTACTOS_DEFECTO,
} from '../../../lib/filtros-guardados-logica';

import { TituloDePantalla } from '../../../components/comun/titulo-de-pantalla';

/** Apilada: «etiqueta · valor» a lo ancho de la tarjeta. Con sitio: celda normal de la tabla. */
const CELDA =
  'col-span-2 flex items-baseline justify-between gap-3 before:shrink-0 before:font-normal before:text-neutral-600 before:content-[attr(data-etiqueta)] @4xl:table-cell @4xl:px-4 @4xl:py-3 @4xl:before:content-none dark:before:text-neutral-400';

export default function ContactosPage() {
  const { esDemo } = useModoDemo();
  const { sesion } = usePermisos();
  const rolActivo = sesion?.acceso?.rol ?? null;
  const [pagina, setPagina] = useState(() => obtenerMockPaginaContactos());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarContactos = () => {
    setCargando(true);
    setError(null);
    listarContactos()
      .then((datos) => {
        setPagina(datos);
        setError(null);
      })
      .catch((err) => {
        console.warn('Error al cargar contactos de CRM API:', err);
        setError(
          formatearErrorAmigable(err, 'No fue posible consultar el directorio de contactos.'),
        );
      })
      .finally(() => {
        setCargando(false);
      });
  };

  useEffect(() => {
    cargarContactos();
  }, [esDemo]);

  // Filtros persistidos en localStorage con opción de limpiar (T-103)
  const {
    filtros: filtrosPersistidos,
    actualizarFiltro,
    limpiarFiltros,
    tieneFiltrosActivos,
  } = useFiltrosPersistidos(CLAVE_FILTROS_CONTACTOS, FILTROS_CONTACTOS_DEFECTO);

  const busqueda = filtrosPersistidos.busqueda;
  const etiquetaFiltro = filtrosPersistidos.etiquetaFiltro;
  const consentimientoFiltro = filtrosPersistidos.consentimientoFiltro;

  const setBusqueda = (v: string) => actualizarFiltro('busqueda', v);
  const setEtiquetaFiltro = (v: string) => actualizarFiltro('etiquetaFiltro', v);
  const setConsentimientoFiltro = (v: string) => actualizarFiltro('consentimientoFiltro', v);

  // Contacto seleccionado para la ficha lateral
  const [contactoSeleccionado, setContactoSeleccionado] = useState<ContactoDeLista | null>(null);

  // Lista de etiquetas únicas para el selector
  const etiquetasDisponibles = useMemo(
    () => obtenerEtiquetasDisponibles(pagina.datos),
    [pagina.datos],
  );

  // Filtrado de contactos
  const contactosFiltrados = useMemo(
    () => filtrarContactos(pagina.datos, busqueda, etiquetaFiltro, consentimientoFiltro),
    [pagina.datos, busqueda, etiquetaFiltro, consentimientoFiltro],
  );

  const manejarExportarCSV = () => {
    const csv = exportarContactosCSV(contactosFiltrados);
    descargarArchivoCSV(csv, `contactos-viajapro-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  // Métricas rápidas
  const totalPromocionales = pagina.datos.filter((c) =>
    c.consentimientos.includes('PROMOCIONAL'),
  ).length;

  return (
    <>
      {/* Contenido Principal */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-neutral-100 text-neutral-900 select-none dark:bg-neutral-950 dark:text-neutral-100">
        {/* Cabecera */}
        <header className="flex flex-col border-b border-neutral-200 bg-white px-6 py-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center space-x-2.5">
                <div className="bg-acento-50 text-acento-700 dark:bg-acento-950/60 dark:text-acento-400 flex h-8 w-8 items-center justify-center rounded-xl">
                  <Users className="h-4 w-4" />
                </div>
                <TituloDePantalla
                  modulo="contactos"
                  className="text-base font-bold tracking-tight text-neutral-900 dark:text-neutral-100"
                />
                <DistintivoDatosDemo />
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  {pagina.datos.length} contactos
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                Directorio comercial, preferencias de viaje y consentimientos (Ley 1581 / Meta)
              </p>
            </div>

            {/* Métricas rápidas de cabecera */}
            <div className="flex items-center space-x-3 text-xs">
              <div className="flex items-center space-x-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 dark:border-neutral-800 dark:bg-neutral-800/60">
                <ShieldCheck className="text-ok-600 dark:text-ok-400 h-4 w-4" />
                <span className="text-neutral-600 dark:text-neutral-300">
                  Opt-In Marketing: <strong>{totalPromocionales}</strong>
                </span>
              </div>
              <div className="flex items-center space-x-1.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 dark:border-neutral-800 dark:bg-neutral-800/60">
                <Tag className="h-4 w-4 text-neutral-400" />
                <span className="text-neutral-600 dark:text-neutral-300">
                  Segmentos: <strong>{etiquetasDisponibles.length}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Filtros y Búsqueda */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-3 dark:border-neutral-800/70">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              {/* Input de Búsqueda */}
              <div className="relative max-w-sm min-w-[240px] flex-1">
                <Search className="absolute top-3 left-3 h-3.5 w-3.5 text-neutral-400" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre, teléfono o correo..."
                  aria-label="Buscar contactos"
                  className="focus:border-acento-500 min-h-[44px] w-full rounded-xl border border-neutral-200 bg-neutral-50 py-2 pr-3 pl-8 text-xs text-neutral-900 placeholder-neutral-400 focus:bg-white focus:outline-hidden dark:border-neutral-800 dark:bg-neutral-800/50 dark:text-neutral-100"
                />
              </div>

              {/* Selector de Etiqueta */}
              <div className="flex items-center space-x-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <Tag className="h-3.5 w-3.5" />
                <select
                  value={etiquetaFiltro}
                  onChange={(e) => setEtiquetaFiltro(e.target.value)}
                  aria-label="Filtrar por etiqueta"
                  className="focus:border-acento-500 min-h-[44px] rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-xs text-neutral-700 focus:outline-hidden dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                >
                  <option value="todas">Todas las etiquetas</option>
                  {etiquetasDisponibles.map((et) => (
                    <option key={et} value={et}>
                      {et}
                    </option>
                  ))}
                </select>
              </div>

              {/* Selector de Consentimiento */}
              <div className="flex items-center space-x-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <Filter className="h-3.5 w-3.5" />
                <select
                  value={consentimientoFiltro}
                  onChange={(e) => setConsentimientoFiltro(e.target.value)}
                  aria-label="Filtrar por consentimiento"
                  className="focus:border-acento-500 min-h-[44px] rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-2 text-xs text-neutral-700 focus:outline-hidden dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200"
                >
                  <option value="todos">Todos los consentimientos</option>
                  <option value="PROMOCIONAL">Con permiso de Marketing</option>
                  <option value="TRANSACCIONAL">Solo transaccional</option>
                </select>
              </div>

              {/* Botón Limpiar Filtros */}
              {tieneFiltrosActivos && (
                <button
                  type="button"
                  onClick={limpiarFiltros}
                  title="Limpiar filtros guardados"
                  aria-label="Limpiar filtros de contactos"
                  className="flex min-h-[44px] items-center rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-semibold text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 focus:outline-hidden dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                >
                  Limpiar filtros
                </button>
              )}

              {/* Botón Exportar CSV (T-119) */}
              <button
                type="button"
                onClick={manejarExportarCSV}
                data-testid="boton-exportar-contactos-csv"
                title="Exportar listado a CSV en formato es-CO (separador punto y coma, UTF-8 con BOM)"
                aria-label="Exportar contactos a CSV"
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 shadow-2xs hover:bg-neutral-50 hover:text-neutral-900 focus:outline-hidden dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
              >
                <Download className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                <span>Exportar CSV</span>
              </button>
            </div>

            <div className="text-[11px] text-neutral-400">
              Mostrando {contactosFiltrados.length} de {pagina.datos.length}
            </div>
          </div>
          {tieneFiltrosActivos && <AvisoSoloLocal que="los filtros recordados" className="mt-2" />}
        </header>

        {/* Tabla de Contactos con Estados (0c.25) */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          {error ? (
            <AvisoErrorAccionable
              error={construirMensajeErrorAccionable(error, 'CONTACTOS_LISTA')}
              onReintentar={cargarContactos}
            />
          ) : cargando ? (
            <div className="overflow-hidden overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs dark:border-neutral-800 dark:bg-neutral-900">
              <EsqueletoTabla filas={6} />
            </div>
          ) : (
            // Una sola tabla: si su caja no da para las siete columnas, cada fila se apila como
            // tarjeta. Se mide el contenedor y no la pantalla: con el menú lateral, a 768 px tampoco cabe.
            <div className="@container">
              <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs dark:border-neutral-800 dark:bg-neutral-900">
                <table className="block w-full text-left text-xs @4xl:table">
                  <thead className="hidden border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 @4xl:table-header-group dark:border-neutral-800 dark:bg-neutral-800/50 dark:text-neutral-400">
                    <tr>
                      <th className="px-5 py-3">Contacto / Viajero</th>
                      <th className="px-4 py-3">Teléfono WhatsApp</th>
                      <th className="px-4 py-3">Correo</th>
                      <th className="px-4 py-3">Etiquetas</th>
                      <th className="px-4 py-3">Consentimiento</th>
                      <th className="px-4 py-3">Último Contacto</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-neutral-100 @4xl:table-row-group dark:divide-neutral-800">
                    {contactosFiltrados.length === 0 ? (
                      <tr className="block @4xl:table-row">
                        <td colSpan={7} className="block p-2 @4xl:table-cell">
                          <AvisoVacio
                            titulo="No hay contactos que mostrar"
                            descripcion={
                              busqueda
                                ? `No hay contactos que coincidan con "${busqueda}"`
                                : etiquetaFiltro !== 'todas' || consentimientoFiltro !== 'todos'
                                  ? 'Prueba a restablecer los filtros para ver todos los contactos.'
                                  : 'El directorio está vacío. Añade contactos desde la bandeja o sincroniza con el CRM.'
                            }
                            accion={{
                              label: 'Restablecer filtros',
                              onClick: limpiarFiltros,
                            }}
                          />
                        </td>
                      </tr>
                    ) : (
                      contactosFiltrados.map((c, idx) => {
                        const avatarColores = generarColorAvatar(c.id);
                        const iniciales = obtenerIniciales(c.nombre, c.telefono);
                        const tienePromocional = c.consentimientos.includes('PROMOCIONAL');

                        return (
                          <tr
                            key={c.id}
                            onClick={() => setContactoSeleccionado(c)}
                            className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 p-3 transition-colors hover:bg-cyan-50/40 @4xl:table-row @4xl:p-0 dark:hover:bg-neutral-800/40 ${obtenerClaseEscalonada(idx)}`}
                          >
                            {/* Nombre + Avatar */}
                            <td className="col-start-1 row-start-1 min-w-0 self-center @4xl:px-5 @4xl:py-3">
                              <div className="flex items-center space-x-3">
                                <div
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold select-none"
                                  style={{
                                    backgroundColor: avatarColores.bg,
                                    color: avatarColores.text,
                                  }}
                                >
                                  {iniciales}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-neutral-900 dark:text-neutral-100">
                                    {c.nombre || 'Sin nombre registrado'}
                                  </p>
                                  <p className="truncate text-[10px] text-neutral-400">
                                    Cliente desde {formatearFecha(c.creadoEn, { estilo: 'corta' })}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Teléfono */}
                            <td
                              data-etiqueta="Teléfono"
                              className={`cifra font-medium text-neutral-700 dark:text-neutral-300 ${CELDA}`}
                            >
                              {formatearTelefonoVisual(c.telefono, rolActivo)}
                            </td>

                            {/* Correo */}
                            <td
                              data-etiqueta="Correo"
                              className={`text-neutral-500 dark:text-neutral-400 ${CELDA}`}
                            >
                              <span className="block min-w-0 truncate @4xl:max-w-[160px]">
                                {c.correo || '—'}
                              </span>
                            </td>

                            {/* Etiquetas */}
                            <td data-etiqueta="Etiquetas" className={CELDA}>
                              <div className="flex max-w-xs flex-wrap justify-end gap-1 @4xl:justify-start">
                                {c.etiquetas.slice(0, 2).map((et) => (
                                  <span
                                    key={et}
                                    className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                                  >
                                    {et}
                                  </span>
                                ))}
                                {c.etiquetas.length > 2 && (
                                  <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[9px] font-bold text-neutral-500 dark:bg-neutral-800">
                                    +{c.etiquetas.length - 2}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Consentimiento */}
                            <td data-etiqueta="Consentimiento" className={CELDA}>
                              <span
                                className={`inline-flex items-center space-x-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  tienePromocional
                                    ? 'bg-ok-50 text-ok-800 dark:bg-ok-950/60 dark:text-ok-300'
                                    : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                                }`}
                              >
                                <UserCheck className="h-3 w-3" />
                                <span>
                                  {tienePromocional ? 'Transaccional + Mkt' : 'Transaccional'}
                                </span>
                              </span>
                            </td>

                            {/* Último contacto */}
                            <td
                              data-etiqueta="Último contacto"
                              className={`text-[11px] text-neutral-500 dark:text-neutral-400 ${CELDA}`}
                            >
                              {c.ultimoContactoEn ? formatearFecha(c.ultimoContactoEn) : '—'}
                            </td>

                            {/* Acciones */}
                            <td className="col-start-2 row-start-1 self-center text-right @4xl:px-4 @4xl:py-3">
                              <div className="flex items-center justify-end space-x-2">
                                <EnlaceAConversacion
                                  contactoId={c.id}
                                  termino={terminoDeBusquedaDelContacto(c)}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Abrir chat en bandeja"
                                  aria-label={`Abrir chat con ${c.nombre || 'este contacto'}`}
                                  className="hover:text-acento-600 dark:hover:text-acento-400 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 @4xl:min-h-[36px] @4xl:min-w-[36px] dark:text-neutral-400 dark:hover:bg-neutral-800"
                                >
                                  <MessageSquare className="h-4 w-4" />
                                </EnlaceAConversacion>
                                <Link
                                  href={`/contactos/${c.id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Abrir Ficha 360"
                                  aria-label={`Abrir la ficha de ${c.nombre || 'este contacto'}`}
                                  className="hover:text-acento-600 dark:hover:text-acento-400 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 @4xl:min-h-[36px] @4xl:min-w-[36px] dark:text-neutral-400 dark:hover:bg-neutral-800"
                                >
                                  <ChevronRight className="h-4 w-4" />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Drawer de Detalle de Contacto */}
      {contactoSeleccionado && (
        <FichaDetalleContacto
          contacto={contactoSeleccionado}
          onCerrar={() => setContactoSeleccionado(null)}
        />
      )}
    </>
  );
}
