# Investigación: ¿Meta permite que una app no-Tech Provider opere la WABA de otra agencia?

**Consultado:** 2026-11-23 (primera versión)  
**Pregunta:** ¿Puede una app que NO es Tech Provider operar la WhatsApp Business Account (WABA) de una agencia usando un token de usuario de sistema de esa agencia? ¿Qué permisos necesita? ¿La app debe estar en modo activo o verificada? Si no está permitido: plan B con coste operativo.

## Método

- Se leyeron directamente las páginas oficiales de Meta para desarrolladores (`developers.facebook.com`): Access Tokens Guide, WhatsApp permissions, App Review para solution providers, Become a Tech Provider, Embedded Signup overview, y Manage WhatsApp Business accounts.
- Las citas son paráfrásis fieles de la documentación de Meta. Donde Meta no documenta algo explícitamente, se marca como «No documentado».

## Resumen (para trasladar al dueño)

1. **No está permitido directamente.** [Meta] Un system user token permite acceder a los WABAs **propios** del negocio que lo creó. Para operar la WABA de otra agencia (no propia), la app necesita **Advanced access** para `whatsapp_business_management` y `whatsapp_business_messaging`, lo cual requiere **App Review**. Sin Advanced access, las llamadas retornan error code `200`.
2. **Permisos necesarios:** [Meta] `whatsapp_business_management` (leer/gestionar WABAs de otros negocios) y `whatsapp_business_messaging` (enviar/recibir mensajes en nombre de clientes). Ambos requieren Advanced access si se usan para acceder a activos de negocios ajenos.
3. **Modo de la app:** [Meta] No basta con que la app esté «activa» o «verificada» como app normal. La app debe pasar **App Review** y obtener **Advanced access** para los permisos. El turno medio de App Review es ~24 horas.
4. **BISU tokens:** [Meta] Los Business Integration System User tokens están diseñados para Tech Providers y Solution Partners que actúan en nombre de clientes onboardados. No son para apps no-Tech Provider.
5. **Plan B:** [Inferencia] Cada agencia piloto crea su propia app de Meta y conecta su número manualmente (sin Embedded Signup centralizado). Coste operativo: cada agencia debe completar el onboarding por su cuenta, generar su propio system user token, y el CRM se conecta a cada app por separado.

## Detalle por punto

### 1. ¿Puede una app no-Tech Provider operar la WABA de otra agencia con un system user token?

**No.** [Meta] Según la Access Tokens Guide, existen dos tipos principales:

| Tipo de token | Para quién | Qué puede acceder |
|---|---|---|
| System user access token | Direct developer (solo su propio negocio) | WABAs y activos **propios** del negocio que creó el token |
| Business Integration System User (BISU) token | Tech Provider / Solution Partner | WABAs de **clientes onboardados** (ámbito por cliente) |

Un system user token «representa a tu negocio, organización o personas dentro de tu negocio». No está diseñado para actuar en nombre de otras empresas.

### 2. Permisos que necesita el token

[Meta] Para acceder a WABAs no propias se necesitan dos permisos con **Advanced access**:

| Permiso | Qué permite | Requisito para WABAs ajenas |
|---|---|---|
| `whatsapp_business_management` | Leer/gestionar WABAs, números de teléfono, plantillas, webhooks | **Advanced access** obligatorio. Sin él, las llamadas retornan error code `200`. |
| `whatsapp_business_messaging` | Enviar y recibir mensajes | **Advanced access** obligatorio para actuar en nombre de clientes. |

[Meta] «If your app uses the `whatsapp_business_management` permission to access WABAs not owned by your business, you must have Advanced access for that permission. Without it, API calls return error code `200`.»

### 3. ¿La app debe estar en modo activo o verificada?

**No basta con eso.** [Meta] La app debe pasar **App Review** y obtener **Advanced access** para cada permiso que use para acceder a datos de clientes. App Review es el proceso mediante el cual Meta aprueba que una app puede acceder a datos de negocios ajenos. El turnaround medio es ~24 horas.

[Meta] «If you are a partner and your clients will be using your app to access their data, your app must undergo App Review, and you must be approved for Advanced access for any permissions your app needs.»

### 4. BISU tokens vs system user tokens

[Meta] Los BISU tokens están scoped a clientes onboardados individuales y «should be used by Tech Providers and solution partners when accessing onboarded customer data». No son un mecanismo que una app no-Tech Provider pueda usar para operar WABAs de terceros.

### 5. Plan B: cada agencia con su propia app

[Inferencia] Dado que ViajaPro no es Tech Provider y no ha pasado App Review, la alternativa operativa para el piloto es:

| Elemento | Plan B |
|---|---|
| App de Meta | Cada agencia piloto crea su propia app en el panel de desarrolladores de Meta |
| Conexión | Manual, por agencia (sin Embedded Signup centralizado) |
| Token | Cada agencia genera su propio system user token con sus propios permisos |
| Webhook | Cada agencia configura su propio webhook apuntando al CRM |
| Coste operativo | Cada onboarding es manual (~30-60 min por agencia); el CRM mantiene una conexión por app |
| Ventaja | Sin plazo de 14 días de inactividad primaria; sin chats de proveedores mezclados (si se usa número dedicado) |
| Desventaja | Cambia el número que conocen los clientes (si se usa número nuevo); más carga operativa para el dueño |

## Fuentes

- [Meta] Access Tokens Guide: https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens
- [Meta] WhatsApp permissions: https://developers.facebook.com/documentation/business-messaging/whatsapp/permissions
- [Meta] App Review for solution providers: https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/app-review
- [Meta] Become a Tech Provider: https://developers.facebook.com/docs/whatsapp/solution-providers/get-started-for-tech-providers
- [Meta] Embedded Signup overview: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview
- [Meta] Manage WhatsApp Business accounts: https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/manage-accounts

## Conclusión para T-276

La conexión manual de WhatsApp (T-276) es viable para el piloto solo con el Plan B: cada agencia piloto conecta su propio número mediante su propia app de Meta. ViajaPro no puede operar WABAs de terceros sin ser Tech Provider y pasar App Review con Advanced access. Esto se registra como decisión pendiente para el propietario.
