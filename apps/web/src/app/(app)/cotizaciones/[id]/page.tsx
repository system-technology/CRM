'use client';

/**
 * Pantalla de Cotización Guardada y Control de Versiones (0c.22).
 *
 * Muestra la cabecera oficial y el histórico completo de versiones inmutables.
 * Cada versión conserva la instantánea exacta cotizada (paquete, fecha, pasajeros, líneas, total).
 * Modificar crea la versión siguiente (POST /api/v1/cotizaciones/:id/versiones)
 * manteniendo las versiones anteriores 100% inalteradas.
 * Venta comercial transparente y calculada (R10). Todo a 375 px.
 */

import React, { Suspense, use, useEffect, useLayoutEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Calendar,
  Clock,
  Copy,
  Check,
  Edit3,
  Users,
  AlertCircle,
  FileText,
  User,
  MessageSquare,
  Send,
  Printer,
  Shield,
  Scale,
  CheckCircle2,
} from 'lucide-react';
import type {
  Acomodacion,
  CotizacionGuardada,
  ContactoDeLista,
  ResumenDeArchivo,
} from '@viajapro/contracts';
import { MigasDePan } from '../../../../components/comun/migas-de-pan';
import {
  formatearDinero,
  formatearFecha,
  formatearTelefono,
  formatearFechaHora,
} from '../../../../lib/formato';
import {
  obtenerCotizacionGuardadaApi,
  anadirVersionCotizacionApi,
  duplicarVersionCotizacionApi,
  cambiarEstadoCotizacionApi,
} from '../../../../lib/cotizaciones-api';
import {
  armarCuerpoAnadirVersion,
  ordenarVersiones,
  obtenerUltimaVersion,
  interpretarErrorCotizaciones,
  calcularDesgloseMargen,
} from '../../../../lib/cotizaciones-logica';
import { EnlacesDelViaje } from '../../../../components/comun/enlaces-del-viaje';
import {
  archivoDeLaCotizacion,
  enlaceDeArchivo,
  enlaceDeCobro,
  enlaceDeContacto,
  enlaceDeConversacion,
  etiquetaDelArchivo,
  hrefArchivo,
  soloEnlaces,
} from '../../../../lib/enlaces-viaje-logica';
import { useEnlacesDelViaje } from '../../../../lib/use-enlaces-del-viaje';
import { usePermisos } from '../../../../lib/permisos';
import { useEstablecerTituloDocumento } from '../../../../lib/titulo-documento-contexto';
import {
  accionAceptarCotizacion,
  archivoTrasAceptar,
  ESPERAS_DE_BUSQUEDA_DEL_ARCHIVO,
  type BusquedaDelArchivo,
} from '../../../../lib/aceptar-cotizacion-logica';
import { listarArchivos } from '../../../../lib/archivos-api';
import { CampoFecha } from '../../../../components/comun/campo-fecha';
import { TablaDeLineas } from '../../../../components/cotizador/tabla-de-lineas';

// Carga diferida de modales pesados (T-130)
const ModalEnviarWhatsAppCotizacion = dynamic(
  () =>
    import('../../../../components/cotizaciones/modal-enviar-whatsapp-cotizacion').then(
      (m) => m.ModalEnviarWhatsAppCotizacion,
    ),
  { ssr: false },
);

const ModalAceptarCotizacion = dynamic(
  () =>
    import('../../../../components/cotizaciones/modal-aceptar-cotizacion').then(
      (m) => m.ModalAceptarCotizacion,
    ),
  { ssr: false },
);

const ModalCompararVersiones = dynamic(
  () =>
    import('../../../../components/cotizaciones/modal-comparar-versiones').then(
      (m) => m.ModalCompararVersiones,
    ),
  { ssr: false },
);

interface PageProps {
  params?: Promise<{ id: string }>;
}

export default function PaginaCotizacionGuardada(props: PageProps) {
  // `useSearchParams` (la conversación de origen) pide un límite de Suspense.
  return (
    <Suspense
      fallback={
        <div className="flex-1 bg-neutral-50 p-4 dark:bg-neutral-950">
          <div className="h-40 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900" />
        </div>
      }
    >
      <ContenidoCotizacionGuardada {...props} />
    </Suspense>
  );
}

function ContenidoCotizacionGuardada({ params: paramsPromise }: PageProps) {
  const routerParams = useParams();
  const searchParams = useSearchParams();
  // La conversación desde la que se cotizó; si no viene en la URL, se busca por el contacto.
  const conversacionParam = searchParams.get('conversacion');
  const idFromParams = routerParams?.['id'] as string | undefined;

  let idFromProps: string | undefined;
  if (paramsPromise) {
    try {
      const unwrapped = use(paramsPromise);
      idFromProps = unwrapped.id;
    } catch {
      // Ignorar fallo si no es un Promise directamente unwrappable
    }
  }

  const id = idFromProps ?? idFromParams ?? '01932000-0000-7000-8000-000000000001';
  const { puedeVerNetoYMargen, puedeEscribirCotizacion, tienePermiso } = usePermisos();

  const [cotizacion, setCotizacion] = useState<CotizacionGuardada | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<{
    codigo: string;
    mensaje: string;
    esErrorAgencia: boolean;
  } | null>(null);

  // Versión seleccionada actualmente
  const [versionSeleccionadaNumero, setVersionSeleccionadaNumero] = useState<number>(1);
  const [copiado, setCopiado] = useState(false);

  // Modal WhatsApp y duplicación de versiones (T-107)
  const [modalWhatsAppAbierto, setModalWhatsAppAbierto] = useState(false);
  const [duplicandoVersion, setDuplicandoVersion] = useState(false);
  const [notificacion, setNotificacion] = useState<{
    texto: string;
    tipo: 'exito' | 'error';
  } | null>(null);

  // Contacto asociado
  // Piezas del mismo viaje (contacto, conversación, file): una petición por pieza, no por fila.
  const enlaces = useEnlacesDelViaje(cotizacion?.contactoId ?? null);
  const contacto: ContactoDeLista | null =
    enlaces.contacto.tipo === 'listo' ? enlaces.contacto.valor : null;
  // La vía por el canal solo existe si hay una conversación con este viajero.
  const conversacionDeEnvio: string | null =
    conversacionParam ??
    (enlaces.conversacionId.tipo === 'listo' ? enlaces.conversacionId.valor : null);
  const buscandoConversacion = !conversacionParam && enlaces.conversacionId.tipo === 'cargando';
  const archivoDeOrigen =
    enlaces.archivos.tipo === 'listo' && cotizacion
      ? archivoDeLaCotizacion(enlaces.archivos.valor, cotizacion.id)
      : null;

  // Aceptación del viajero y el archivo de viaje que nace de ella (T-563)
  const [modalAceptarAbierto, setModalAceptarAbierto] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [errorAceptar, setErrorAceptar] = useState<string | null>(null);
  /** El id de la cotización recién aceptada; dispara la búsqueda de su archivo de viaje. */
  const [cotizacionRecienAceptada, setCotizacionRecienAceptada] = useState<string | null>(null);
  const [reintentoDeBusqueda, setReintentoDeBusqueda] = useState(0);
  const [busquedaArchivo, setBusquedaArchivo] = useState<BusquedaDelArchivo | null>(null);

  // Modal para crear nueva versión
  const [modalModificarAbierto, setModalModificarAbierto] = useState(false);
  const [modalCompararAbierto, setModalCompararAbierto] = useState(false);
  const [guardandoVersion, setGuardandoVersion] = useState(false);
  const [errorModificar, setErrorModificar] = useState<string | null>(null);

  // Cargar datos de la cotización
  useEffect(() => {
    setCargando(true);
    setErrorCarga(null);

    obtenerCotizacionGuardadaApi(id)
      .then((data) => {
        setCotizacion(data);
        const ultima = obtenerUltimaVersion(data.versiones);
        if (ultima) {
          setVersionSeleccionadaNumero(ultima.numero);
        }
      })
      .catch((err: unknown) => {
        setErrorCarga(interpretarErrorCotizaciones(err));
      })
      .finally(() => {
        setCargando(false);
      });
  }, [id]);

  // Título de pestaña con el título de la cotización (N8 del diagnóstico T-618)
  const { establecerTitulo } = useEstablecerTituloDocumento();
  useLayoutEffect(() => {
    if (!cotizacion?.titulo) return;
    establecerTitulo(`${cotizacion.titulo} · ViajaPro`);
  }, [establecerTitulo, cotizacion?.titulo]);

  // Versiones ordenadas cronológicamente
  const versionesCronologicas = useMemo(() => {
    if (!cotizacion) return [];
    return ordenarVersiones(cotizacion.versiones, 'asc');
  }, [cotizacion]);

  // Versión actualmente en vista
  const versionActual = useMemo(() => {
    if (!cotizacion) return null;
    return (
      cotizacion.versiones.find((v) => v.numero === versionSeleccionadaNumero) ??
      obtenerUltimaVersion(cotizacion.versiones) ??
      null
    );
  }, [cotizacion, versionSeleccionadaNumero]);

  // Formulario de modificación (para nueva versión)
  const [modFecha, setModFecha] = useState('');
  const [modAdultos, setModAdultos] = useState(2);
  const [modNinos, setModNinos] = useState(0);
  const [modInfantes, setModInfantes] = useState(0);
  const [modAcomodacion, setModAcomodacion] = useState<Acomodacion>('DOBLE');
  const [modVigenteHasta, setModVigenteHasta] = useState('');

  // Sincronizar formulario al abrir modal de modificación
  const abrirModalModificar = () => {
    if (!versionActual) return;
    setModFecha(versionActual.fechaSalida);
    setModAdultos(versionActual.adultos);
    setModNinos(versionActual.ninos);
    setModInfantes(versionActual.infantes);
    setModAcomodacion((versionActual.acomodacion as Acomodacion) || 'DOBLE');
    setModVigenteHasta(versionActual.vigenteHasta || '');
    setErrorModificar(null);
    setModalModificarAbierto(true);
  };

  const manejarCrearNuevaVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cotizacion || !versionActual) return;

    setGuardandoVersion(true);
    setErrorModificar(null);

    try {
      const cuerpo = armarCuerpoAnadirVersion({
        paqueteId: versionActual.paqueteId,
        fecha: modFecha,
        adultos: modAdultos,
        ninos: modNinos,
        infantes: modInfantes,
        acomodacion: modAcomodacion,
        vigenteHasta: modVigenteHasta || undefined,
      });

      const cotizacionActualizada = await anadirVersionCotizacionApi(cotizacion.id, cuerpo);
      setCotizacion(cotizacionActualizada);

      // Seleccionar automáticamente la nueva versión creada
      const ultima = obtenerUltimaVersion(cotizacionActualizada.versiones);
      if (ultima) {
        setVersionSeleccionadaNumero(ultima.numero);
      }

      setModalModificarAbierto(false);
    } catch (err: unknown) {
      const interpretado = interpretarErrorCotizaciones(err);
      setErrorModificar(interpretado.mensaje);
    } finally {
      setGuardandoVersion(false);
    }
  };

  // ===========================================================================
  // Aceptación del viajero (T-563)
  // ===========================================================================

  /** El archivo de viaje recién abierto, cuando la búsqueda ya lo encontró. */
  const archivoRecienAbierto =
    busquedaArchivo?.fase === 'encontrado'
      ? { id: busquedaArchivo.archivoId, numero: busquedaArchivo.numero }
      : null;

  /** Si la pantalla ofrece marcar aceptada, y en qué forma. Decide `aceptar-cotizacion-logica`. */
  const accionAceptar = accionAceptarCotizacion({
    estado: cotizacion?.estado ?? 'BORRADOR',
    puedeEscribirCotizacion,
  });

  const manejarAceptar = async () => {
    if (!cotizacion || aceptando) return;
    setAceptando(true);
    setErrorAceptar(null);
    try {
      const actualizada = await cambiarEstadoCotizacionApi(cotizacion.id, 'ACEPTADA');
      setCotizacion(actualizada);
      setModalAceptarAbierto(false);
      // El archivo de viaje todavía no existe: lo abre el servidor al procesar la aceptación.
      setBusquedaArchivo({ fase: 'buscando' });
      setReintentoDeBusqueda(0);
      setCotizacionRecienAceptada(actualizada.id);
    } catch (err: unknown) {
      setErrorAceptar(interpretarErrorCotizaciones(err).mensaje);
    } finally {
      setAceptando(false);
    }
  };

  /**
   * Busca el archivo de viaje que nació de la aceptación, unas cuantas veces y con pausas: la
   * respuesta de la API no lo trae porque lo abre el consumidor del evento (ADR-0024 §1). Lo que
   * no aparece no se pinta: la pantalla dice que sigue buscando o que se demoró, nunca enlaza a un
   * archivo que no vio.
   */
  useEffect(() => {
    if (!cotizacionRecienAceptada) return;
    let vigente = true;

    const esperar = (ms: number) =>
      new Promise<void>((resolver) => {
        setTimeout(resolver, ms);
      });

    const buscar = async () => {
      for (let intento = 0; intento <= ESPERAS_DE_BUSQUEDA_DEL_ARCHIVO.length; intento++) {
        let lista: ResumenDeArchivo[] = [];
        try {
          lista = await listarArchivos('TODOS');
        } catch (e: unknown) {
          console.warn('[cotizacion] No se pudo consultar los archivos de viaje:', e);
        }
        if (!vigente) return;

        const agotados = intento === ESPERAS_DE_BUSQUEDA_DEL_ARCHIVO.length;
        const resultado = archivoTrasAceptar(lista, cotizacionRecienAceptada, { agotados });
        setBusquedaArchivo(resultado);
        if (resultado.fase !== 'buscando') return;

        await esperar(ESPERAS_DE_BUSQUEDA_DEL_ARCHIVO[intento] ?? 3_000);
        if (!vigente) return;
      }
    };

    void buscar();
    return () => {
      vigente = false;
    };
  }, [cotizacionRecienAceptada, reintentoDeBusqueda]);

  // Duplicar versión actual como versión N+1 (T-107)
  const manejarDuplicarVersion = async () => {
    if (!cotizacion || !versionActual || duplicandoVersion) return;
    setDuplicandoVersion(true);
    try {
      const actualizada = await duplicarVersionCotizacionApi(cotizacion.id, versionActual.numero);
      setCotizacion(actualizada);
      const ultima = obtenerUltimaVersion(actualizada.versiones);
      if (ultima) {
        setVersionSeleccionadaNumero(ultima.numero);
      }
      setNotificacion({
        texto: `Versión ${versionActual.numero} duplicada exitosamente como Versión ${ultima?.numero ?? ''}.`,
        tipo: 'exito',
      });
      setTimeout(() => setNotificacion(null), 3500);
    } catch (err: unknown) {
      const interpretado = interpretarErrorCotizaciones(err);
      setNotificacion({
        texto: `Error al duplicar versión: ${interpretado.mensaje}`,
        tipo: 'error',
      });
      setTimeout(() => setNotificacion(null), 4000);
    } finally {
      setDuplicandoVersion(false);
    }
  };

  // Generador de propuesta WhatsApp para la versión seleccionada
  const copiarPropuestaWhatsApp = () => {
    if (!cotizacion || !versionActual) return;

    const nombreViajero = contacto?.nombre || 'Viajero';
    const linesText = versionActual.lineas
      .map((l) => `  • ${l.nombre} (${l.veces}x) — *${formatearDinero(l.total)}*`)
      .join('\n');

    const mensaje = `¡Hola, ${nombreViajero}! Te comparto la ${cotizacion.titulo} (Versión ${versionActual.numero}):

🌴 *${versionActual.paqueteNombre.toUpperCase()}*
📍 *Destino:* ${versionActual.destino}
📅 *Fecha de Salida:* ${formatearFecha(versionActual.fechaSalida)} (${versionActual.noches} noches)
👥 *Pasajeros:* ${versionActual.adultos} adulto(s)${versionActual.ninos > 0 ? `, ${versionActual.ninos} niño(s)` : ''}${versionActual.infantes > 0 ? `, ${versionActual.infantes} infante(s)` : ''}

📋 *Desglose de Tarifas:*
${linesText}

💰 *TOTAL VENTA:* *${formatearDinero(versionActual.venta)}*
${versionActual.vigenteHasta ? `⏳ *Oferta vigente hasta:* ${formatearFecha(versionActual.vigenteHasta)}\n` : ''}
_Quedo muy atento a cualquier consulta para confirmar tu reserva._`;

    void navigator.clipboard.writeText(mensaje).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    });
  };

  return (
    <>
      <div className="flex-1 bg-neutral-50 dark:bg-neutral-950">
        <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
          {/* Migas de pan de turismo y estado oficial (T-034) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MigasDePan
              elementos={[
                { etiqueta: 'Hoy', href: '/' },
                { etiqueta: 'Cotizaciones', href: '/cotizaciones' },
                {
                  etiqueta: cotizacion?.titulo
                    ? cotizacion.titulo
                    : `Cotización #${id.slice(0, 8)}`,
                },
              ]}
              mostrarBotonVolver
              volverHref={conversacionParam ? `/bandeja/${conversacionParam}` : '/cotizaciones'}
              volverTexto={conversacionParam ? 'Volver al chat' : 'Volver a Cotizaciones'}
            />

            <span className="bg-acento-100 text-acento-800 dark:bg-acento-950 dark:text-acento-300 rounded-full px-3 py-1 text-sm font-bold">
              Cotización Oficial Guardada
            </span>
          </div>

          {/* Estado de carga (Esqueleto - 0c.25) */}
          {cargando && (
            <div className="animate-pulse space-y-6 select-none">
              <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
                  <div className="space-y-2">
                    <div className="h-4 w-48 rounded bg-neutral-200 dark:bg-neutral-700" />
                    <div className="h-3 w-32 rounded bg-neutral-100 dark:bg-neutral-800" />
                  </div>
                  <div className="h-8 w-24 rounded-lg bg-neutral-200 dark:bg-neutral-700" />
                </div>
                <div className="mt-6 space-y-3">
                  <div className="h-3.5 w-full rounded bg-neutral-100 dark:bg-neutral-800" />
                  <div className="h-3.5 w-5/6 rounded bg-neutral-100 dark:bg-neutral-800" />
                </div>
                <div className="mt-8 flex justify-between border-t border-neutral-100 pt-4 dark:border-neutral-800">
                  <div className="h-3 w-20 rounded bg-neutral-100 dark:bg-neutral-800" />
                  <div className="bg-acento-200 dark:bg-acento-900 h-6 w-32 rounded" />
                </div>
              </div>
            </div>
          )}

          {/* Error de carga (404 honesto) */}
          {!cargando && errorCarga && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">
                    {errorCarga.codigo === 'COTIZACION_NO_ENCONTRADA'
                      ? 'Cotización no encontrada'
                      : 'Error al consultar la cotización'}
                  </h3>
                  <p className="mt-1 text-sm">{errorCarga.mensaje}</p>
                  <div className="mt-4">
                    <Link
                      href="/cotizador"
                      className="boton-primario inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-bold shadow-xs"
                    >
                      Ir al Cotizador
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Notificación de acción rápida (Éxito o Error) */}
          {notificacion && (
            <div
              role="status"
              className={`animate-in fade-in flex items-center justify-between gap-3 rounded-2xl p-4 text-sm font-semibold shadow-xs duration-200 ${
                notificacion.tipo === 'exito'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {notificacion.tipo === 'exito' ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{notificacion.texto}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotificacion(null)}
                aria-label="Cerrar aviso"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                ✕
              </button>
            </div>
          )}

          {/* Aceptada: a dónde ir ahora (T-563). El archivo lo abre el servidor, así que se dice
              lo que de verdad está pasando y no se enlaza a lo que todavía no existe. */}
          {busquedaArchivo && (
            <div
              role="status"
              data-testid="aviso-cotizacion-aceptada"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-xs dark:border-emerald-900/60 dark:bg-emerald-950/30"
            >
              <p className="flex items-center gap-2 text-sm font-black text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Cotización aceptada. Enhorabuena por la venta.</span>
              </p>

              {busquedaArchivo.fase === 'encontrado' && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-emerald-900/85 dark:text-emerald-200/85">
                    El archivo de viaje de este pasajero ya está abierto.
                  </p>
                  <Link
                    href={hrefArchivo(busquedaArchivo.archivoId)}
                    data-testid="enlace-archivo-recien-abierto"
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700"
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Abrir{' '}
                      {busquedaArchivo.numero === null
                        ? 'el archivo de viaje'
                        : etiquetaDelArchivo(busquedaArchivo.numero)}
                    </span>
                  </Link>
                </div>
              )}

              {busquedaArchivo.fase === 'buscando' && (
                <p className="mt-3 text-sm text-emerald-900/85 dark:text-emerald-200/85">
                  Se está abriendo el archivo de viaje de este pasajero: tarda unos segundos. Aquí
                  aparecerá el enlace en cuanto exista.
                </p>
              )}

              {busquedaArchivo.fase === 'demorada' && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-emerald-900/85 dark:text-emerald-200/85">
                    El archivo de viaje todavía no aparece. La aceptación quedó registrada; el
                    archivo se abre aparte y puede tardar un poco más.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="btn-reintentar-busqueda-archivo"
                      onClick={() => {
                        setBusquedaArchivo({ fase: 'buscando' });
                        setReintentoDeBusqueda((n) => n + 1);
                      }}
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-emerald-800 dark:bg-neutral-900 dark:text-emerald-200"
                    >
                      Buscarlo de nuevo
                    </button>
                    <Link
                      href="/viajes"
                      data-testid="enlace-todos-los-archivos"
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700"
                    >
                      Ver archivos de viaje
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Contenido de la Cotización Guardada */}
          {!cargando && !errorCarga && cotizacion && versionActual && (
            <>
              {/* Cabecera Principal */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-neutral-100 px-2.5 py-0.5 text-sm font-bold text-neutral-700 uppercase dark:bg-neutral-800 dark:text-neutral-300">
                        {cotizacion.estado}
                      </span>
                      <span className="text-sm text-neutral-400">
                        Registrada: {formatearFecha(cotizacion.creadaEn)}
                      </span>
                    </div>

                    <h1 className="mt-2 text-2xl font-black text-neutral-900 dark:text-white">
                      {cotizacion.titulo}
                    </h1>

                    <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-neutral-600 dark:text-neutral-400">
                      <span className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-neutral-400" />
                        Viajero: <strong>{contacto?.nombre || 'Contacto registrado'}</strong>
                      </span>
                      {contacto?.telefono && (
                        <span className="font-mono text-neutral-500">
                          ({formatearTelefono(contacto.telefono)})
                        </span>
                      )}
                      <span className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-neutral-400" />
                        Historial: {cotizacion.versiones.length}{' '}
                        {cotizacion.versiones.length === 1 ? 'versión' : 'versiones'}
                      </span>
                    </div>

                    <EnlacesDelViaje
                      className="mt-3"
                      enlaces={soloEnlaces([
                        enlaceDeConversacion(
                          conversacionParam
                            ? { tipo: 'listo', valor: conversacionParam }
                            : enlaces.conversacionId,
                        ),
                        enlaceDeContacto(cotizacion.contactoId, contacto?.nombre),
                        enlaceDeArchivo(
                          archivoRecienAbierto
                            ? { tipo: 'listo', valor: archivoRecienAbierto }
                            : enlaces.archivos.tipo === 'cargando'
                              ? enlaces.archivos
                              : { tipo: 'listo', valor: archivoDeOrigen },
                        ),
                        enlaceDeCobro(
                          archivoRecienAbierto ?? archivoDeOrigen,
                          tienePermiso('cobro.ver'),
                        ),
                      ])}
                    />
                  </div>

                  {/* Acciones de Cabecera: WhatsApp, Modificar y Duplicar Versión (T-107) */}
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {conversacionDeEnvio ? (
                      <Link
                        href={`/bandeja/${conversacionDeEnvio}?enviarCotizacion=${cotizacion.id}`}
                        data-testid="btn-enviar-en-conversacion"
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 sm:w-auto"
                        title="Enviar esta cotización por el canal de la agencia, en el chat con el viajero"
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        <span>Enviar en esta conversación</span>
                      </Link>
                    ) : (
                      <p
                        data-testid="aviso-sin-conversacion"
                        className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-700 sm:max-w-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        {buscandoConversacion
                          ? 'Buscando la conversación de WhatsApp de este viajero…'
                          : 'Este viajero no tiene una conversación abierta en la bandeja: para enviarla por el canal, empieza el chat desde la bandeja.'}
                      </p>
                    )}

                    <button
                      type="button"
                      data-testid="btn-abrir-modal-whatsapp"
                      onClick={() => setModalWhatsAppAbierto(true)}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 shadow-xs transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      title="Abre WhatsApp fuera del canal de la agencia: no queda en el chat ni cambia el estado"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      <span>Abrir en la app de WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={abrirModalModificar}
                      className="boton-primario flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold shadow-xs transition-colors"
                      title="Modificar parámetros creando una nueva versión"
                    >
                      <Edit3 className="h-4 w-4" />
                      <span>Modificar</span>
                    </button>

                    <Link
                      href={`/cotizaciones/${cotizacion.id}/imprimir`}
                      data-testid="enlace-vista-imprimible"
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 shadow-xs transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      title="Abrir vista imprimible A4 para el cliente (sin neto ni margen)"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Imprimir / PDF</span>
                    </Link>

                    <button
                      type="button"
                      data-testid="btn-duplicar-version"
                      onClick={() => void manejarDuplicarVersion()}
                      disabled={duplicandoVersion}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 shadow-xs transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      title="Duplicar esta versión exacta como versión siguiente"
                    >
                      <Copy className="h-4 w-4" />
                      <span>
                        {duplicandoVersion ? 'Duplicando...' : `Duplicar v${versionActual.numero}`}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="btn-comparar-versiones"
                      onClick={() => setModalCompararAbierto(true)}
                      disabled={cotizacion.versiones.length < 2}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 shadow-xs transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      title={
                        cotizacion.versiones.length < 2
                          ? 'Se requieren al menos 2 versiones para comparar'
                          : 'Comparar diferencias lado a lado entre dos versiones'
                      }
                    >
                      <Scale className="h-4 w-4" />
                      <span>Comparar versiones</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Cierre de la venta: el viajero aceptó (T-563) */}
              {accionAceptar.ofrecida && (
                <div
                  data-testid="franja-cierre-de-venta"
                  className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/60 dark:bg-emerald-950/30"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                      La propuesta está en manos del viajero
                    </p>
                    <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-200/80">
                      Cuando confirme, márcala aceptada: se abre el archivo de viaje con la versión{' '}
                      {cotizacion.versionEnviada ?? versionActual.numero}, y la cotización queda
                      cerrada.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-marcar-aceptada"
                    onClick={() => {
                      setErrorAceptar(null);
                      setModalAceptarAbierto(true);
                    }}
                    disabled={!accionAceptar.habilitada}
                    title={accionAceptar.habilitada ? undefined : accionAceptar.explicacion}
                    aria-disabled={accionAceptar.habilitada ? undefined : true}
                    className="flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>El viajero aceptó</span>
                  </button>
                </div>
              )}

              {/* Selector de Versiones (Tabs/Pills) */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-neutral-500">
                    Historial de versiones ({versionesCronologicas.length})
                  </span>
                  <span className="text-sm text-neutral-400">
                    Haga clic en una versión para ver exactamente lo que se cotizó ese día
                  </span>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {versionesCronologicas.map((v) => {
                    const activa = v.numero === versionActual.numero;
                    const fechaTxt = formatearFechaHora(v.creadaEn);

                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVersionSeleccionadaNumero(v.numero)}
                        className={`flex min-h-[44px] items-center gap-3 rounded-xl border px-4 py-2 text-sm font-semibold transition-all ${
                          activa
                            ? 'border-acento-600 bg-acento-50 text-acento-950 dark:border-acento-500 dark:bg-acento-950/40 dark:text-acento-200 shadow-xs'
                            : 'border-neutral-200 bg-neutral-50/70 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-800/40 dark:text-neutral-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-full text-sm font-black ${
                              activa
                                ? 'bg-acento-700 text-white'
                                : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200'
                            }`}
                          >
                            {v.numero}
                          </span>
                          <span className="font-bold">Versión {v.numero}</span>
                        </div>

                        <span className="text-sm font-normal opacity-75">({fechaTxt})</span>

                        <span className="cifra font-extrabold text-neutral-900 dark:text-white">
                          {formatearDinero(v.venta)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detalle de la Versión Activa */}
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Columna Izquierda: Parámetros e Invariantes + Panel Auditoría Confidencial */}
                <div className="space-y-4 lg:col-span-4">
                  {/* Tarjeta de Parámetros de Viaje */}
                  <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
                      <span className="text-acento-700 dark:text-acento-300 text-sm font-bold">
                        Detalles de la Versión {versionActual.numero}
                      </span>
                      <span className="flex items-center gap-1 text-sm text-neutral-400">
                        <Clock className="h-3 w-3" />
                        {formatearFechaHora(versionActual.creadaEn)}
                      </span>
                    </div>

                    <div className="mt-4 space-y-3 text-sm">
                      <div>
                        <span className="text-neutral-500">Paquete Turístico:</span>
                        <p className="font-bold text-neutral-900 dark:text-white">
                          {versionActual.paqueteNombre}
                        </p>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-neutral-500">Destino:</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {versionActual.destino}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-neutral-500">Fecha de Salida:</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {formatearFecha(versionActual.fechaSalida)} ({versionActual.noches}{' '}
                          noches)
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-neutral-500">Pasajeros:</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {versionActual.adultos} adt
                          {versionActual.ninos > 0 ? `, ${versionActual.ninos} chd` : ''}
                          {versionActual.infantes > 0 ? `, ${versionActual.infantes} inf` : ''}
                        </span>
                      </div>

                      {versionActual.acomodacion && (
                        <div className="flex items-center justify-between">
                          <span className="text-neutral-500">Acomodación:</span>
                          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                            {versionActual.acomodacion}
                          </span>
                        </div>
                      )}

                      {versionActual.vigenteHasta && (
                        <div className="flex items-center justify-between border-t border-neutral-100 pt-2 dark:border-neutral-800">
                          <span className="text-neutral-500">Oferta válida hasta:</span>
                          <span className="font-bold text-amber-700 dark:text-amber-400">
                            {formatearFecha(versionActual.vigenteHasta)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Panel de Auditoría Interna de Margen Comercial (ADR-0011 / R10) */}
                  {/* Estricto: Sólo se renderiza si el usuario cuenta con cotizacion.ver_neto_y_margen */}
                  {puedeVerNetoYMargen && (
                    <div
                      data-testid="panel-auditoria-margen"
                      className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-xs dark:border-amber-900/40 dark:bg-amber-950/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/60 pb-3 dark:border-amber-900/60">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                          <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                            Auditoría de Margen (ADR-0011)
                          </h3>
                        </div>
                        <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-sm font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                          cotizacion.ver_neto_y_margen
                        </span>
                      </div>

                      {(() => {
                        const desglose = calcularDesgloseMargen(versionActual, true);
                        return (
                          <div className="mt-4 space-y-2.5 text-sm">
                            <div className="flex items-center justify-between rounded-xl bg-white/80 p-2.5 shadow-2xs dark:bg-neutral-900/80">
                              <span className="text-neutral-600 dark:text-neutral-400">
                                Costo Neto Total:
                              </span>
                              <span className="cifra font-extrabold text-neutral-900 dark:text-white">
                                {desglose.netoTotalCOP !== undefined
                                  ? formatearDinero({
                                      unidades: String(desglose.netoTotalCOP),
                                      moneda: 'COP',
                                    })
                                  : 'No disponible'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between rounded-xl bg-white/80 p-2.5 shadow-2xs dark:bg-neutral-900/80">
                              <span className="text-neutral-600 dark:text-neutral-400">
                                Margen Bruto (COP):
                              </span>
                              <span className="cifra font-extrabold text-emerald-700 dark:text-emerald-400">
                                {desglose.margenBrutoCOP !== undefined
                                  ? formatearDinero({
                                      unidades: String(desglose.margenBrutoCOP),
                                      moneda: 'COP',
                                    })
                                  : 'No disponible'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between rounded-xl bg-white/80 p-2.5 shadow-2xs dark:bg-neutral-900/80">
                              <span className="text-neutral-600 dark:text-neutral-400">
                                Margen % Comercial:
                              </span>
                              <span className="cifra text-acento-700 dark:text-acento-400 font-extrabold">
                                {desglose.margenPorcentaje !== undefined
                                  ? `${desglose.margenPorcentaje}%`
                                  : 'N/A'}
                              </span>
                            </div>

                            <div className="flex items-center justify-between rounded-xl bg-white/80 p-2.5 shadow-2xs dark:bg-neutral-900/80">
                              <span className="text-neutral-600 dark:text-neutral-400">
                                Base de Cálculo:
                              </span>
                              <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                                {desglose.baseCalculo ?? 'SOBRE_EL_NETO'}
                              </span>
                            </div>

                            <p className="pt-1 text-sm leading-relaxed text-amber-800 dark:text-amber-300">
                              * Confidencial: El neto del mayorista y el margen se omiten en
                              propuestas por WhatsApp y al cliente final (R10).
                            </p>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Columna Derecha: Tabla de Líneas y Total */}
                <div className="space-y-6 lg:col-span-8">
                  {/* Desglose de Líneas */}
                  <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                          Líneas de Precio — Versión {versionActual.numero}
                        </h2>
                        <p className="text-sm text-neutral-500">
                          Tarifas congeladas en el momento de crear esta versión
                        </p>
                      </div>
                      <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-sm font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        {versionActual.lineas.length}{' '}
                        {versionActual.lineas.length === 1 ? 'línea' : 'líneas'}
                      </span>
                    </div>

                    <TablaDeLineas
                      testId="lineas-de-la-version"
                      columnas={[
                        { id: 'concepto', titulo: 'Concepto', esConcepto: true },
                        { id: 'modalidad', titulo: 'Modalidad' },
                        { id: 'cantidad', titulo: 'Cantidad', derecha: true },
                        ...(puedeVerNetoYMargen
                          ? [
                              { id: 'neto', titulo: 'Neto Unit.', derecha: true },
                              { id: 'margen', titulo: 'Margen Unit.', derecha: true },
                            ]
                          : []),
                        { id: 'unitario', titulo: 'Precio Unitario', derecha: true },
                        {
                          id: 'subtotal',
                          titulo: 'Subtotal Venta',
                          derecha: true,
                          esSubtotal: true,
                        },
                      ]}
                      filas={versionActual.lineas.map((linea) => ({
                        clave: linea.tarifaId,
                        celdas: {
                          concepto: linea.nombre,
                          modalidad: linea.unidad === 'POR_PERSONA' ? 'Por persona' : 'Por grupo',
                          cantidad: `${linea.veces}x`,
                          neto: linea.margen
                            ? formatearDinero({
                                unidades: String(
                                  Math.max(
                                    0,
                                    parseInt(linea.precioUnitario.unidades, 10) -
                                      parseInt(linea.margen.unidades, 10),
                                  ),
                                ),
                                moneda: linea.precioUnitario.moneda,
                              })
                            : '—',
                          margen: linea.margen ? formatearDinero(linea.margen) : '—',
                          unitario: formatearDinero(linea.precioUnitario),
                          subtotal: formatearDinero(linea.total),
                        },
                      }))}
                      etiquetaTotal={`Total Venta Versión ${versionActual.numero}:`}
                      total={formatearDinero(versionActual.venta)}
                    />
                  </div>

                  {/* Acciones de WhatsApp */}
                  <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs sm:flex-row dark:border-neutral-800 dark:bg-neutral-900">
                    <div>
                      <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                        Propuesta para WhatsApp (Versión {versionActual.numero})
                      </h4>
                      <p className="text-sm text-neutral-600">
                        Copia el texto comercial para pegarlo donde lo necesites. El envío con
                        seguimiento de estado es «Enviar en esta conversación».
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={copiarPropuestaWhatsApp}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-bold text-neutral-700 shadow-xs transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                      >
                        {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        <span>{copiado ? '¡Copiado!' : 'Copiar Texto'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal de Envío WhatsApp (T-107) */}
              {modalWhatsAppAbierto && (
                <ModalEnviarWhatsAppCotizacion
                  cotizacion={cotizacion}
                  contacto={contacto}
                  versionInicial={versionActual.numero}
                  abierto={modalWhatsAppAbierto}
                  alCerrar={() => setModalWhatsAppAbierto(false)}
                />
              )}
            </>
          )}

          {/* Modal Crear Nueva Versión («Modificar») */}
          {modalModificarAbierto && versionActual && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-modal-modificar"
              className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs duration-200"
            >
              <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4 dark:border-neutral-800">
                  <div className="flex items-center gap-2.5">
                    <div className="bg-acento-100 text-acento-700 dark:bg-acento-950/60 dark:text-acento-300 flex h-9 w-9 items-center justify-center rounded-xl">
                      <Edit3 className="h-5 w-5" />
                    </div>
                    <div>
                      <h2
                        id="titulo-modal-modificar"
                        className="text-base font-bold text-neutral-900 dark:text-white"
                      >
                        Crear Versión {(cotizacion?.versiones.length ?? 1) + 1}
                      </h2>
                      <p className="text-sm text-neutral-500">
                        Modifica composición de viaje conservando la Versión {versionActual.numero}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setModalModificarAbierto(false)}
                    disabled={guardandoVersion}
                    aria-label="Cerrar modal"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                  >
                    ×
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    void manejarCrearNuevaVersion(e);
                  }}
                  className="space-y-4 p-6 text-sm"
                >
                  {errorModificar && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <p className="font-semibold">{errorModificar}</p>
                    </div>
                  )}

                  {/* Fecha de Salida */}
                  <div>
                    <label
                      htmlFor="input-mod-fecha"
                      className="flex items-center gap-1.5 font-bold text-neutral-700 dark:text-neutral-300"
                    >
                      <Calendar className="h-3.5 w-3.5 text-neutral-400" />
                      Fecha de salida *
                    </label>
                    <CampoFecha
                      id="input-mod-fecha"
                      valor={modFecha}
                      onChange={setModFecha}
                      disabled={guardandoVersion}
                      required
                      className="focus:border-acento-600 focus:ring-acento-600 mt-1.5 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 shadow-2xs focus:ring-1 focus:outline-hidden dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                    />
                  </div>

                  {/* Pasajeros */}
                  <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-800/40">
                    <span className="flex items-center gap-1.5 font-bold text-neutral-700 dark:text-neutral-300">
                      <Users className="h-3.5 w-3.5 text-neutral-400" />
                      Composición de Pasajeros
                    </span>

                    {/* Adultos */}
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-600 dark:text-neutral-400">
                        Adultos (mín 1):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModAdultos(Math.max(1, modAdultos - 1))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          -
                        </button>
                        <span className="cifra w-6 text-center text-sm font-bold text-neutral-900 dark:text-white">
                          {modAdultos}
                        </span>
                        <button
                          type="button"
                          onClick={() => setModAdultos(modAdultos + 1)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Niños */}
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-600 dark:text-neutral-400">
                        Niños (2-11 años):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModNinos(Math.max(0, modNinos - 1))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          -
                        </button>
                        <span className="cifra w-6 text-center text-sm font-bold text-neutral-900 dark:text-white">
                          {modNinos}
                        </span>
                        <button
                          type="button"
                          onClick={() => setModNinos(modNinos + 1)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Infantes */}
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-600 dark:text-neutral-400">
                        Infantes (&lt; 2 años):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModInfantes(Math.max(0, modInfantes - 1))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          -
                        </button>
                        <span className="cifra w-6 text-center text-sm font-bold text-neutral-900 dark:text-white">
                          {modInfantes}
                        </span>
                        <button
                          type="button"
                          onClick={() => setModInfantes(modInfantes + 1)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-300 bg-white font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Acomodación */}
                  <div>
                    <label
                      htmlFor="select-mod-acomodacion"
                      className="font-bold text-neutral-700 dark:text-neutral-300"
                    >
                      Acomodación
                    </label>
                    <select
                      id="select-mod-acomodacion"
                      value={modAcomodacion}
                      onChange={(e) => setModAcomodacion(e.target.value as Acomodacion)}
                      disabled={guardandoVersion}
                      className="focus:border-acento-600 focus:ring-acento-600 mt-1.5 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 shadow-2xs focus:ring-1 focus:outline-hidden dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                    >
                      <option value="SENCILLA">Sencilla (1 persona)</option>
                      <option value="DOBLE">Doble (2 personas)</option>
                      <option value="TRIPLE">Triple (3 personas)</option>
                      <option value="CUADRUPLE">Cuádruple (4 personas)</option>
                    </select>
                  </div>

                  {/* Vigente Hasta */}
                  <div>
                    <label
                      htmlFor="input-mod-vigente"
                      className="font-bold text-neutral-700 dark:text-neutral-300"
                    >
                      Válida hasta (opcional)
                    </label>
                    <CampoFecha
                      id="input-mod-vigente"
                      valor={modVigenteHasta}
                      onChange={setModVigenteHasta}
                      disabled={guardandoVersion}
                      className="focus:border-acento-600 focus:ring-acento-600 mt-1.5 min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 shadow-2xs focus:ring-1 focus:outline-hidden dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                    />
                  </div>

                  <p className="text-sm text-neutral-500">
                    * El servidor recalculará los importes oficiales. La Versión{' '}
                    {versionActual.numero} no cambiará.
                  </p>

                  <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setModalModificarAbierto(false)}
                      disabled={guardandoVersion}
                      className="flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 px-4 py-2.5 text-sm font-bold text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={guardandoVersion}
                      className="boton-primario flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold shadow-xs"
                    >
                      {guardandoVersion ? (
                        <>
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          <span>Guardando nueva versión...</span>
                        </>
                      ) : (
                        <span>Guardar Versión {(cotizacion?.versiones.length ?? 1) + 1}</span>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
          {/* Confirmación de la aceptación del viajero (T-563) */}
          {modalAceptarAbierto && cotizacion && versionActual && (
            <ModalAceptarCotizacion
              abierto={modalAceptarAbierto}
              nombreViajero={contacto?.nombre ?? null}
              numeroDeVersion={cotizacion.versionEnviada ?? versionActual.numero}
              totalDeLaVenta={versionActual.venta}
              confirmando={aceptando}
              error={errorAceptar}
              onConfirmar={() => void manejarAceptar()}
              onCerrar={() => {
                if (!aceptando) setModalAceptarAbierto(false);
              }}
            />
          )}
          {/* Modal Comparar Versiones Lado a Lado (T-128) */}
          {modalCompararAbierto && cotizacion && cotizacion.versiones.length >= 2 && (
            <ModalCompararVersiones
              abierto={modalCompararAbierto}
              onCerrar={() => setModalCompararAbierto(false)}
              versiones={cotizacion.versiones}
              versionInicialA={1}
              versionInicialB={versionActual?.numero ?? 2}
              tituloCotizacion={cotizacion.titulo}
            />
          )}
        </div>
      </div>
    </>
  );
}
