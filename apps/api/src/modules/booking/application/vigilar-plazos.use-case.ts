/**
 * Vigilancia de los dos plazos del mayorista (ADR-0024 §3.6, T-244): antes de cada plazo, y cuando
 * vence, deja UN aviso por reserva y plazo en el outbox. El aviso no cambia el estado de la reserva:
 * que se cayó lo sabe el mayorista y el asesor la marca `CAIDA`; el sistema solo grita.
 *
 * Recorre las agencias de una en una, cada una en su propia transacción bajo RLS. El fallo de una no
 * impide a las demás. Varias réplicas a la vez no duplican: la marca se escribe con
 * `WHERE aviso_… IS NULL` y solo quien la gana escribe el evento.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PuertoAvisoDeEventosDeDominio } from '../../../shared/puertos/puertos-de-eventos-de-dominio.js';
import { PuertoDeAgenciasVigilables, RepositorioDeAvisosDePlazo } from './puertos-de-vigilancia.js';
import { UMBRAL_DE_AVISO_MS } from '../domain/plazos.js';

export interface ResultadoDeVigilancia {
  agencias: number;
  avisos: number;
  agenciasConFallo: number;
}

/** Solo la clase del error: el mensaje de uno de base puede traer la fila. */
const clase = (error: unknown): string =>
  error instanceof Error ? error.constructor.name : 'ERROR_DESCONOCIDO';

@Injectable()
export class VigilarPlazosUseCase {
  private readonly log = new Logger(VigilarPlazosUseCase.name);

  constructor(
    @Inject(PuertoDeAgenciasVigilables) private readonly agencias: PuertoDeAgenciasVigilables,
    @Inject(RepositorioDeAvisosDePlazo) private readonly avisos: RepositorioDeAvisosDePlazo,
    // T-254: despierta a los consumidores (notifications) justo después de confirmar los avisos.
    @Inject(PuertoAvisoDeEventosDeDominio) private readonly despacho: PuertoAvisoDeEventosDeDominio,
  ) {}

  /** `ahora` llega por parámetro: el dominio no lee el reloj, y las pruebas lo fijan. */
  async ejecutar(ahora: Date): Promise<ResultadoDeVigilancia> {
    const resultado: ResultadoDeVigilancia = { agencias: 0, avisos: 0, agenciasConFallo: 0 };

    // Qué reservas necesitan aviso, calculado por la base con una función SECURITY DEFINER
    // que recorre tenants fijando app.current_tenant (RLS intacta). Solo abrimos una
    // transacción por agencia que realmente tiene reservas por avisar.
    const reservas = await this.agencias.reservasConPlazoPorAvisar(UMBRAL_DE_AVISO_MS);
    const tenantsConReservas = [...new Set(reservas.map((r) => r.tenantId))];

    for (const tenantId of tenantsConReservas) {
      resultado.agencias += 1;
      try {
        const escritos = await this.avisos.avisarAgencia(tenantId, ahora);
        resultado.avisos += escritos;
        // Ya confirmado (la transacción de la agencia terminó): es solo una pista, el barrido la respalda.
        if (escritos > 0) this.despacho.avisar(tenantId);
      } catch (error) {
        resultado.agenciasConFallo += 1;
        this.log.error(`Falló la vigilancia de plazos de una agencia (${clase(error)}).`);
      }
    }
    if (resultado.avisos > 0) {
      this.log.log(
        `Vigilancia de plazos: ${resultado.avisos} aviso(s) en ${resultado.agencias} agencia(s).`,
      );
    }
    return resultado;
  }
}
