/**
 * Implementación, dentro de `inbox`, del puerto `PuertoCanalWhatsappActivo`
 * que `identity` necesita para los primeros pasos del asistente de bienvenida.
 * Ver `shared/puertos/puertos-hacia-inbox.ts`.
 */
import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { PuertoCanalWhatsappActivo } from '../../../shared/puertos/puertos-hacia-inbox.js';

@Injectable()
export class CanalWhatsappActivoDeInbox extends PuertoCanalWhatsappActivo {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    super();
  }

  async existeCanalActivo(tenantId: string): Promise<boolean> {
    return this.prisma.conTenant(async (tx) => {
      const c = await tx.canal.findFirst({
        where: {
          tenantId,
          tipo: 'WHATSAPP',
          estado: 'ACTIVO',
          eliminadoEn: null,
          revocadoEn: null,
        },
        select: { id: true },
      });
      return c !== null;
    });
  }
}
