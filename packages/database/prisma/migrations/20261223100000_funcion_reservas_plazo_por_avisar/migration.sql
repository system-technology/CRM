-- =============================================================================
-- T-253, ADR-0024 §5.3 — `reservas_con_plazo_por_avisar()` para la vigilancia
-- de plazos sin recorrer todas las agencias.
--
-- ADR-0024 §3.6 y §5.3. El despachador de vigilancia de plazos recorre hoy
-- todas las agencias (O(agencias) transacciones por pasada). Esta función
-- devuelve solo los pares (tenant_id, booking_id) de reservas que necesitan
-- un aviso de plazo, para que el adaptador salte directamente a ellas.
--
-- Firma del contrato:
--   public.reservas_con_plazo_por_avisar(p_umbral_ms integer)
--     RETURNS SETOF record (tenant_id uuid, booking_id uuid)
--
-- Para cada agencia ACTIVO/EN_PRUEBA, fija app.current_tenant y consulta
-- bookings bajo RLS (una fila por agencia ve solo esa agencia). Las marcas
-- aviso_* garantizan que cada plazo avisa a lo sumo dos veces (próximo,
-- vencido).
--
-- Superficie del dueño, por COLUMNAS:
--   tenants (id, estado)
--   bookings (id, tenant_id, estado, time_limit, pago_total_vence_en,
--             aviso_time_limit_proximo_en, aviso_time_limit_vencido_en,
--             aviso_pago_total_proximo_en, aviso_pago_total_vencido_en)
-- EXECUTE solo para viajapro_app. search_path vacío, VOLATILE.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La superficie: columnas, no tablas
-- -----------------------------------------------------------------------------
GRANT SELECT ("id", "estado") ON TABLE public.tenants TO viajapro_planificador;
GRANT SELECT (
    "id", "tenant_id", "estado", "time_limit", "pago_total_vence_en",
    "aviso_time_limit_proximo_en", "aviso_time_limit_vencido_en",
    "aviso_pago_total_proximo_en", "aviso_pago_total_vencido_en"
) ON TABLE public.bookings TO viajapro_planificador;

-- -----------------------------------------------------------------------------
-- 2. La función, creada por su dueño (viajapro_planificador)
-- -----------------------------------------------------------------------------
GRANT CREATE ON SCHEMA public TO viajapro_planificador;

SET ROLE viajapro_planificador;

CREATE FUNCTION public.reservas_con_plazo_por_avisar(p_umbral_ms integer)
RETURNS TABLE (tenant_id uuid, booking_id uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $func$
DECLARE
  v_previo   text := pg_catalog.current_setting('app.current_tenant', true);
  v_tenant   uuid;
  v_ahora    timestamptz := pg_catalog.now();
  v_limite   timestamptz := pg_catalog.now() + (p_umbral_ms * interval '1 millisecond');
BEGIN
  -- El umbral debe ser positivo; NULL o negativo cae del lado del error.
  IF NOT COALESCE(p_umbral_ms > 0, false) THEN
    RAISE EXCEPTION 'umbral_ms_invalido: el umbral debe ser positivo'
      USING ERRCODE = '22023';
  END IF;

  FOR v_tenant IN
    SELECT t.id FROM public.tenants t
     WHERE t.estado IN ('ACTIVO'::public.estado_tenant, 'EN_PRUEBA'::public.estado_tenant)
     ORDER BY t.id
  LOOP
    -- Local a la transacción; se devuelve el valor del llamador al terminar.
    PERFORM pg_catalog.set_config('app.current_tenant', v_tenant::text, true);

    RETURN QUERY
      SELECT b.tenant_id, b.id
        FROM public.bookings b
       WHERE b.tenant_id = v_tenant
         AND (
              (b.estado = 'CONFIRMADA'
               AND b.time_limit IS NOT NULL AND b.time_limit <= v_limite
               AND ((b.aviso_time_limit_proximo_en IS NULL AND b.time_limit > v_ahora)
                 OR (b.aviso_time_limit_vencido_en IS NULL AND b.time_limit <= v_ahora)))
           OR (b.estado = 'ABONADA_AL_PROVEEDOR'
               AND b.pago_total_vence_en IS NOT NULL AND b.pago_total_vence_en <= v_limite
               AND ((b.aviso_pago_total_proximo_en IS NULL AND b.pago_total_vence_en > v_ahora)
                 OR (b.aviso_pago_total_vencido_en IS NULL AND b.pago_total_vence_en <= v_ahora)))
         )
      ORDER BY b.id;
  END LOOP;

  PERFORM pg_catalog.set_config('app.current_tenant', COALESCE(v_previo, ''), true);
  RETURN;
END;
$func$;

REVOKE ALL ON FUNCTION public.reservas_con_plazo_por_avisar(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reservas_con_plazo_por_avisar(integer) TO viajapro_app;
COMMENT ON FUNCTION public.reservas_con_plazo_por_avisar(integer) IS
  'ADR-0024 §5.3: pares (tenant_id, booking_id) de reservas que necesitan aviso de plazo
  (time_limit o pago_total_vence_en) dentro del umbral dado en ms, para agencias ACTIVO o
  EN_PRUEBA. Cada plazo avisa a lo sumo dos veces (proximo, vencido), garantizado por las
  marcas aviso_*. RETURNS TABLE (tenant_id uuid, booking_id uuid). Recorre tenants fijando
  app.current_tenant (RLS intacta). Error: 22023 umbral_ms_invalido. EXECUTE solo para
  viajapro_app.';

RESET ROLE;

REVOKE CREATE ON SCHEMA public FROM viajapro_planificador;

-- -----------------------------------------------------------------------------
-- 4. Cinturón: aserciones de aislamiento
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  f record;
  superficie text[];
  esperada constant text[] := ARRAY[
    'public.bookings.aviso_pago_total_proximo_en:SELECT',
    'public.bookings.aviso_pago_total_vencido_en:SELECT',
    'public.bookings.aviso_time_limit_proximo_en:SELECT',
    'public.bookings.aviso_time_limit_vencido_en:SELECT',
    'public.bookings.estado:SELECT',
    'public.bookings.id:SELECT',
    'public.bookings.pago_total_vence_en:SELECT',
    'public.bookings.tenant_id:SELECT',
    'public.bookings.time_limit:SELECT',
    'public.tenants.estado:SELECT',
    'public.tenants.id:SELECT'
  ];
  propias text[];
  concedidas text[];
  miembro_de text[];
BEGIN
  -- El propietario no es credencial, no se salta RLS y no hereda.
  SELECT rolcanlogin, rolbypassrls, rolsuper, rolinherit INTO r
    FROM pg_roles WHERE rolname = 'viajapro_planificador';
  IF r.rolcanlogin OR r.rolbypassrls OR r.rolsuper OR r.rolinherit THEN
    RAISE EXCEPTION 'viajapro_planificador puede iniciar sesión, saltarse RLS o heredar.';
  END IF;
  IF has_schema_privilege('viajapro_planificador', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'viajapro_planificador conserva CREATE sobre public.';
  END IF;

  -- Superficie EXACTA de columnas.
  SELECT array_agg(format('%s.%s.%s:%s', n.nspname, c.relname, a.attname, p.priv)
                   ORDER BY n.nspname, c.relname, a.attname, p.priv)
    INTO superficie
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
   CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) AS p(priv)
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND n.nspname NOT LIKE 'pg\_toast%'
      AND n.nspname NOT LIKE 'pg\_temp%'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND has_column_privilege('viajapro_planificador', c.oid, a.attnum, p.priv)
      AND NOT has_column_privilege('public', c.oid, a.attnum, p.priv);
  IF superficie IS DISTINCT FROM esperada THEN
    RAISE EXCEPTION 'La superficie de viajapro_planificador no es la esperada: %', superficie;
  END IF;

  -- Ni un privilegio de TABLA.
  IF EXISTS (SELECT 1 FROM pg_class c, aclexplode(c.relacl) x
              WHERE x.grantee = 'viajapro_planificador'::regrole) THEN
    RAISE EXCEPTION 'viajapro_planificador tiene un privilegio de tabla.';
  END IF;

  -- No puede leer columnas sensibles.
  IF has_column_privilege('viajapro_planificador', 'public.bookings', 'neto_unidades', 'SELECT')
     OR has_column_privilege('viajapro_planificador', 'public.bookings', 'moneda_iso', 'SELECT') THEN
    RAISE EXCEPTION 'viajapro_planificador no puede leer columnas de dinero de bookings.';
  END IF;

  -- No es miembro de ningún rol.
  SELECT array_agg(m.roleid::regrole::text ORDER BY m.roleid::regrole::text) INTO miembro_de
    FROM pg_auth_members m WHERE m.member = 'viajapro_planificador'::regrole;
  IF miembro_de IS NOT NULL THEN
    RAISE EXCEPTION 'viajapro_planificador es miembro de: %', miembro_de;
  END IF;

  -- Dueño solo de esta función.
  SELECT array_agg(format('%s.%s', n.nspname, p.proname) ORDER BY n.nspname, p.proname)
    INTO propias
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proowner = 'viajapro_planificador'::regrole;
  IF propias IS DISTINCT FROM ARRAY[
        'public.tenants_con_eventos_por_entregar',
        'public.reservas_con_plazo_por_avisar'
      ] THEN
    RAISE EXCEPTION 'viajapro_planificador debe ser dueño solo de las dos funciones; lo es de: %', propias;
  END IF;

  -- La función: firma del contrato, SECURITY DEFINER, search_path vacío, VOLATILE.
  SELECT p.oid, p.prosecdef, p.proconfig, p.provolatile,
         pg_get_function_identity_arguments(p.oid) AS argumentos,
         pg_get_function_result(p.oid) AS resultado
    INTO f
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'reservas_con_plazo_por_avisar';
  IF NOT f.prosecdef THEN
    RAISE EXCEPTION 'reservas_con_plazo_por_avisar no es SECURITY DEFINER.';
  END IF;
  IF f.proconfig IS NULL OR NOT (f.proconfig && ARRAY['search_path=""', 'search_path=']) THEN
    RAISE EXCEPTION 'reservas_con_plazo_por_avisar no tiene search_path vacío: %', f.proconfig;
  END IF;
  IF f.provolatile <> 'v' THEN
    RAISE EXCEPTION 'reservas_con_plazo_por_avisar no es VOLATILE.';
  END IF;
  IF f.argumentos IS DISTINCT FROM 'p_umbral_ms integer'
     OR f.resultado IS DISTINCT FROM 'tenant_id uuid, booking_id uuid' THEN
    RAISE EXCEPTION 'reservas_con_plazo_por_avisar no tiene la firma del contrato: (%) -> %',
      f.argumentos, f.resultado;
  END IF;

  -- EXECUTE: PUBLIC no; viajapro_app sí.
  IF has_function_privilege('public', f.oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC puede ejecutar reservas_con_plazo_por_avisar.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'viajapro_app')
     AND NOT has_function_privilege('viajapro_app', f.oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'viajapro_app no puede ejecutar reservas_con_plazo_por_avisar.';
  END IF;
END;
$$;
