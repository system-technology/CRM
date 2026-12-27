/**
 * `GET /api/v1/agencia/primeros-pasos`: estado de los primeros pasos del asistente de bienvenida
 * (ADR-0030 F5).
 *
 * Responde, para la agencia activa de la sesión, si ya tiene marca, catálogo, equipo y WhatsApp.
 * Cada campo es `hecho: boolean`. No guarda estado: solo lee de la base.
 *
 * Marca y equipo se leen directamente de tablas globales o del contexto de tenant.
 * Catálogo y WhatsApp llegan por puertos declarados aquí e implementados en `quoting` e `inbox`
 * (R4: ningún import entre módulos desde `identity`).
 */
import { Inject, Injectable } from '@nestjs/common';
import type { PrimerosPasos } from '@viajapro/contracts';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { ContextoTenant } from '../../../shared/tenant/contexto-tenant.js';
import { PuertoCanalWhatsappActivo } from '../../../shared/puertos/puertos-hacia-inbox.js';
import { PuertoCatalogoActivo } from '../../../shared/puertos/puertos-hacia-quoting.js';

@Injectable()
export class PrimerosPasosUseCase {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PuertoCatalogoActivo)
    private readonly catalogo: PuertoCatalogoActivo,
    @Inject(PuertoCanalWhatsappActivo)
    private readonly whatsapp: PuertoCanalWhatsappActivo,
  ) {}

  async obtener(): Promise<PrimerosPasos> {
    const { tenantId } = ContextoTenant.obtener();

    // `conTenant` devuelve lo que devuelva su callback. Sin `Promise.all` aqui dentro, el
    // callback entrega un array de promesas de Prisma SIN esperar: `agencia` quedaba siendo un
    // `Prisma__TenantClient` y `miembrosActivos` un `PrismaPromise<number>`, asi que
    // `miembrosActivos > 1` era siempre falso y `agencia?.nombre` siempre `undefined`. El
    // asistente daria todos los pasos por no hechos, en toda agencia y para siempre.
    const [agencia, miembrosActivos] = await this.prisma.conTenant((tx) =>
      Promise.all([
        tx.tenant.findUnique({
          where: { id: tenantId },
          select: { nombre: true },
        }),
        tx.usuario.count({
          where: { tenantId, activo: true, eliminadoEn: null },
        }),
      ]),
    );

    const [tieneCatalogo, tieneWhatsApp] = await Promise.all([
      this.catalogo.existeProductoActivo(tenantId),
      this.whatsapp.existeCanalActivo(tenantId),
    ]);

    return {
      marca: { hecho: !!agencia?.nombre },
      catalogo: { hecho: tieneCatalogo },
      equipo: { hecho: miembrosActivos > 1 },
      whatsapp: { hecho: tieneWhatsApp },
    };
  }
}
