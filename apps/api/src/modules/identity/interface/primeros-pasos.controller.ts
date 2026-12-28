/**
 * `GET /api/v1/agencia/primeros-pasos`: estado de los primeros pasos del asistente de
 * bienvenida (ADR-0030 F5). Cualquier miembro autenticado de la agencia activa.
 */
import { Controller, Get, Inject } from '@nestjs/common';
import type { PrimerosPasos } from '@viajapro/contracts';
import { PrimerosPasosUseCase } from '../application/primeros-pasos.use-case.js';

@Controller('api/v1/agencia/primeros-pasos')
export class PrimerosPasosController {
  constructor(
    @Inject(PrimerosPasosUseCase)
    private readonly primerosPasos: PrimerosPasosUseCase,
  ) {}

  @Get()
  obtener(): Promise<PrimerosPasos> {
    return this.primerosPasos.obtener();
  }
}
