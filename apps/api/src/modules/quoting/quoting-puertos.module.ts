/**
 * Lo que `quoting` ofrece a los demás contextos, y nada más. Mismo esquema que `CrmPuertosModule`:
 * `@Global()` para que `crm` e `inbox` inyecten los símbolos sin importar `quoting` (R4); lo único
 * que comparten son los tokens, que viven en `shared/puertos/`.
 */
import { Global, Module } from '@nestjs/common';
import {
  PuertoCatalogoActivo,
  PuertoCotizacionParaWhatsapp,
  PuertoExistenciaDePaquete,
  PuertoVersionAceptada,
} from '../../shared/puertos/puertos-hacia-quoting.js';
import { PuertoCotizacionesParaReportes } from '../../shared/puertos/puertos-de-reportes.js';
import { CotizacionesParaReportesPrisma } from './infrastructure/cotizaciones-para-reportes.prisma.js';
import { CotizacionParaWhatsappPrisma } from './infrastructure/cotizacion-para-whatsapp.prisma.js';
import {
  CatalogoActivoDeQuoting,
  ExistenciaDePaqueteDeQuoting,
} from './infrastructure/puertos-de-quoting.prisma.js';
import { VersionAceptadaDeQuoting } from './infrastructure/version-aceptada.prisma.js';

@Global()
@Module({
  providers: [
    { provide: PuertoExistenciaDePaquete, useClass: ExistenciaDePaqueteDeQuoting },
    { provide: PuertoCotizacionParaWhatsapp, useClass: CotizacionParaWhatsappPrisma },
    { provide: PuertoVersionAceptada, useClass: VersionAceptadaDeQuoting },
    { provide: PuertoCotizacionesParaReportes, useClass: CotizacionesParaReportesPrisma },
    { provide: PuertoCatalogoActivo, useClass: CatalogoActivoDeQuoting },
  ],
  exports: [
    PuertoExistenciaDePaquete,
    PuertoCotizacionParaWhatsapp,
    PuertoCotizacionesParaReportes,
    PuertoVersionAceptada,
    PuertoCatalogoActivo,
  ],
})
export class QuotingPuertosModule {}
