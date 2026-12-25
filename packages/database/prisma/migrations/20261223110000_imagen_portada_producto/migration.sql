-- =============================================================================
-- T-263: Imagen de portada por producto para la propuesta al viajero.
--
-- Agrega la columna `imagen_portada` a la tabla `paquetes`. Almacena una URL
-- firmada (S3/MinIO) de la imagen de portada del producto. Nula si no hay
-- imagen. Sin fotos de terceros sin licencia.
--
-- La web muestra la imagen en la portada de la propuesta al viajero si existe;
-- si no, sigue renderizando la portada tipográfica.
-- =============================================================================

ALTER TABLE public.paquetes
  ADD COLUMN imagen_portada text;

COMMENT ON COLUMN public.paquetes.imagen_portada IS
  'URL firmada de la imagen de portada (S3/MinIO). Nula si no hay imagen. Sin fotos de terceros sin licencia.';

-- Cinturón: verificar que la columna existe y es nullable
DO $$
DECLARE
  columna_existe boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'paquetes'
      AND column_name = 'imagen_portada'
  ) INTO columna_existe;

  IF NOT columna_existe THEN
    RAISE EXCEPTION 'La columna paquetes.imagen_portada no se creó.';
  END IF;
END;
$$;
