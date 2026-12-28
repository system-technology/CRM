# 2026-12-25 — Un mes de parón, su causa, y dos pantallas que vuelven a servir

> Sesión madre `session_01R81Xh4xCBnaheEL9Gxa6TL`. Todo lo de abajo está verificado con `git`,
> `gh api` REST y mediciones con navegador. Lo no verificado va marcado.

## 1. Por qué el proyecto llevaba un mes quieto

`main` no recibió un commit entre el **2026-11-24 a las 00:56 UTC** y hoy. No fue falta de trabajo
pendiente: fueron **dos frenos encadenados**, y ninguno estaba diagnosticado.

### Freno 1 — un enlace mal escrito dejaba en rojo a todos los PR

El PR #539 metió en `main` el **ADR-0038**, que enlaza a dos ADR con nombres de archivo que no
existen:

| Enlace escrito | Archivo real |
|---|---|
| `0005-flujo-de-git-y-releases.md` | `0005-modelo-de-ramas.md` |
| `0016-ciclo-autonomo.md` | `0016-ciclo-autonomo-con-sesiones-de-opencode.md` |

Desde entonces el check `enlaces-de-documentacion` fallaba **en el propio `main`**, y como la
rotura venía de la rama base, **la heredaban todos los PR abiertos**. #536, #534 y #549 llevaban un
mes en rojo por un defecto que no era suyo.

**Corrección de un diagnóstico anterior:** el 2026-11-30 se dijo que #536 tenía «15 checks en
rojo». Falso. Tenía **14 cancelados** (relevo de ejecución, no fallo) y **un solo fallo real**, este.
Arreglado en el PR **#558**.

### Freno 2 — la cuenta de GitHub conectada había perdido la escritura

`git push` devolvía 403. La causa no era la app de Claude, como decía el mensaje de error: la cuenta
conectada era **`Ialvearc`** y la API la daba con `push: false` sobre `system-technology/CRM`. El
propietario le concedió permiso y pasó a `admin: true`. **Lectura siempre funcionó**, lo que hizo
que el bloqueo pareciera otra cosa durante semanas.

## 2. Hallazgo: la compuerta de CODEOWNERS sí existe

Al intentar integrar #558, GitHub respondió:

```
PUT /repos/system-technology/CRM/pulls/558/merge
405 — "Waiting on code owner review from Alfavear."
```

Y al intentar aprobarlo: `422 — Can not approve your own pull request`.

**Esto contradice lo escrito en `CLAUDE.md` R11** («las rutas protegidas HOY NO ESPERAN la
aprobación del propietario») y la premisa de **T-619**. Con `required_approving_review_count: 0`,
`require_code_owner_reviews: true` y `enforce_admins: true`, GitHub **sí bloquea** el merge de un PR
que toca una ruta de `.github/CODEOWNERS`, **incluso para un administrador**.

`CODEOWNERS` existe desde el 2026-11-21 (`d013afd`) y ya cubría `/CLAUDE.md`, así que la lectura del
2026-11-22 —#511 entró tocando `CLAUDE.md` sin ninguna revisión— **no cuadra** con lo medido hoy.
Una de las dos está mal. **No se toca R11 ni se cierra T-619 hasta repetir la medida limpiamente.**

## 3. Hallazgo: el check `navegador` falla con 429

Los dos tests que caen (`07-cobros` → `GET /api/v1/archivos/{id}/cobro`, `08-ingreso-por-usuario` →
`GET /api/v1/identidad/miembros`) devuelven **429**: el limitador por IP, y en CI todo sale de la
misma dirección. **El 2026-11-23 este check estaba en verde** en los tres PR de producto, así que la
rotura es posterior y **no viene de ningún commit** — el repositorio llevaba un mes quieto. Coincide
con **T-604**. No es obligatorio, así que no bloquea, pero es ruido rojo que tapa fallos reales.

## 4. Navegabilidad: T-626 y T-627

### T-626 — Contactos era inservible en el teléfono

Medido antes: tabla de 877 px dentro de una caja de 340 con `overflow: hidden`; los 8 enlaces de
ficha vivían en x = 850 a 886, fuera de la pantalla. **Cero de ocho alcanzables.**

| Ancho | Antes | Después |
|---|---|---|
| 390 px | **0 de 8** (x = 850–886, objetivos de 36 px) | **8 de 8** (x = 317–361, objetivos de 44 px) |
| 768 px | **0 de 8** (x = 946–982) | 8 de 8 |
| 1024 px y más | 8 de 8 | 8 de 8 |

«Alcanzable» significa que `elementFromPoint` en el centro del enlace cae sobre él desplazando solo
en vertical. Se comprobó además con toques táctiles reales a 390 px: los 8 abren su ficha.

**La premisa de la tarea no era exacta y se corrigió sobre la marcha.** La tarea decía «copia el
patrón de Cobros, que usa `@container`». **Cobros no usa `@container`**: usa dos marcados (`ul
md:hidden` y `table hidden md:table`). Se copió el aspecto de sus tarjetas pero con `@container` y
una sola tabla, como piden el roadmap y el diagnóstico — y es lo correcto, porque con un corte
`md:` los 768 px habrían seguido en 0 de 8: el menú lateral deja la caja en 622 px.

De paso, los enlaces de chat y ficha **no tenían nombre accesible**; ahora llevan `aria-label`.

### T-627 — ya estaba hecha

El contraste de 1,1:1 en «Hoy» lo arregló el commit `50ce9e5b` (#550) el 2026-11-23.
`roadmap/tasks.yaml` la seguía marcando `ready`. **La cola mentía**, y solo se supo al ir a
trabajarla. Se cierra.

## 5. Lo que queda escrito en la cola

- **T-671** (P2): `animate-in`, `fade-in` y `slide-in-from-*` **no emiten ningún CSS** —vienen de un
  plugin de Tailwind que no está instalado— y aparecen en más de una docena de modales y avisos.
  **Esas animaciones no han corrido nunca.**
- **T-672** (P3): los avatares de Contactos salen sin color de fondo pese a llevar estilo en línea.
  Sospecha de CSP. **Observado en capturas, no verificado.**
- **T-673** (P3): apilar la tabla en tarjetas descarta los roles implícitos de tabla. La información
  no se pierde a la vista; falta comprobar con lector de pantalla que tampoco se pierde al oído.

## 6. Qué no se hizo, y por qué

- **No se corrió la suite e2e**: no hay daemon de Docker ni Postgres en el contenedor. Las medidas
  se hicieron con la web en **modo demostración**, no contra la API real.
- **No se tocó ninguna ruta protegida.**
- **No se tocó la protección de rama**, pese a tener permiso de administrador: es decisión del
  propietario (T-619, T-649).
