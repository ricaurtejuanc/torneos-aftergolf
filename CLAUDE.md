@AGENTS.md

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Response style

Responses to the user (Spanish) must be executive: **maximum 5 lines**. State what was
done (acción) and what's next (próximos pasos), summarized — no step-by-step narration,
no code excerpts unless explicitly asked. If something requires the user to act themselves
(a dashboard, an external setting), include the direct link.

## Commands

```bash
npm run dev      # Next.js dev server (Turbopack)
npm run build    # Production build — run this + lint before considering any change done
npm run lint     # ESLint (eslint-config-next); no separate typecheck script, but
                  # `npm run build` runs the TypeScript compiler as part of the build
npm run start    # Serve a production build locally
```

There is no test framework configured (no `test` script, no test files). Correctness is
verified via `npm run build` (typechecks the whole project) and `npm run lint`.

Database schema changes go through Supabase MCP tools (`apply_migration`, `execute_sql`),
not local tooling — see "Database & migrations" below.

## Architecture

Next.js 16 (App Router, Turbopack, React 19) + Supabase (Postgres, Auth, Storage, RLS),
deployed on Vercel. This is a SaaS platform for amateur golf clubs/associations to run
their tournament calendar, registrations, payments, tee-time sheets, and results/rankings
— **multi-tenant**: each client organization is a row in `organizadores`, and almost every
content table (`torneos`, `ligas_pool`, `jugadores`, `patrocinadores`, `configuracion`,
`usuarios_admin`, `consultas_contacto`) carries an `organizador_id`.

### Tenant resolution

`src/proxy.ts` (Next 16 renamed `middleware.ts` → `proxy.ts`; the exported function is
`proxy`, not `middleware` — see `AGENTS.md`) resolves which organizador a request belongs
to by matching the request's `Host` header against `organizadores.dominio`, with a
hard-coded fallback organizador (AJAG) so unmatched hosts (localhost, Vercel preview URLs,
a club domain not yet configured) still render something. The lookup hits Supabase's REST
API directly (no supabase-js, to avoid depending on cookies there) and is cached in-memory
per host for 5 minutes (`cacheOrganizador` in `proxy.ts`) — this was the biggest
contributor to slow TTFB before the cache was added, since the middleware runs on every
navigation. The resolved id is passed downstream via an `x-organizador-id` request header;
`src/lib/data/organizador.ts` reads it (`obtenerOrganizadorActual`) for Server
Components/actions that need "the current tenant" without a more specific context (e.g.
the public contact form). Where a row already has its own `organizador_id` (a torneo, a
consulta), prefer joining/selecting that directly over re-resolving from the request —
it's the authoritative value.

The bare parent domain (`DOMINIO_PLATAFORMA` = `torneos.aftergolf.es`, checked via
`DOMINIOS_LANDING` in `proxy.ts`) serves a product landing page (`/producto`) instead of
any tenant's site — rewritten via the proxy, not a real route at `/`. `proxy.ts` also
308-redirects the auto-generated Vercel preview alias to the canonical custom domain so
it's never the one people see/share.

`/god` (super-admin, see below) is likewise not any organizador's site: visiting it from a
client subdomain (`*.torneos.aftergolf.es`, e.g. `ajag.torneos.aftergolf.es/god`)
308-redirects to the same path on `DOMINIO_PLATAFORMA`; `localhost` and Vercel preview
hosts are exempt so `/god` stays testable pre-deploy. The root layout also skips rendering
`SiteHeader`/`SiteFooter` (AJAG's tenant chrome) for both the landing and `/god`, via an
`x-show-landing`/`x-show-god` request header set in the proxy and read in
`src/app/layout.tsx`. Because Supabase Auth cookies are host-scoped (no shared
`domain: '.torneos.aftergolf.es'` configured), a session started on a client subdomain
does **not** carry over to `DOMINIO_PLATAFORMA` — a super-admin must log in directly on
`torneos.aftergolf.es` to reach `/god` without an extra login bounce.

`organizadores` has a public SELECT policy for active rows (name/logo/color/contact email
are meant to be shown), separate from the super-admin-only INSERT/UPDATE policies.

### Auth & three admin surfaces

- Public users: Supabase Auth (Google OAuth + magic link). `src/lib/supabase/{server,client,middleware}.ts`
  are the three client constructors (server components/actions, browser, proxy — each
  needs its own cookie handling).
- `/admin/*`: per-organizador staff, gated by a row in `usuarios_admin` (`getUsuarioAdmin()`
  in `src/lib/auth`). This is where tournaments, leagues, results, sponsors, and inquiries
  are managed for *your* organizador. `/admin/administradores` lets an existing admin add
  more admins for their own organizador self-service (by email, once that person has
  logged in at least once — there's no `getUserByEmail` in this SDK version, so it does a
  paginated linear scan of `auth.admin.listUsers()`), instead of requiring a SQL insert for
  every admin after the first. `usuarios_admin`'s RLS policies are scoped by
  `organizador_id_actual()` (an admin can only see/manage admins of their own
  organizador) — this was a real gap fixed alongside that panel: earlier policies checked
  `is_admin()` globally, so any admin from any organizador could manage any other's admins.
  The other multi-tenant tables were audited afterwards and are scoped the same way. What
  RLS alone could not express — *what* a player may write in their own `inscripciones` /
  `pedidos_pago` rows (estado, precio, cupo, linked pedido) — is enforced by the triggers in
  `00000000000070_seguridad_escrituras_jugador.sql`, which mirror the web flow's rules and only
  apply to `anon`/`authenticated` requests (service_role and the tournament's own admin
  bypass them). Change those triggers in the same PR as any change to the registration or
  payment flow, or legitimate writes will start failing with `42501`. Storage UPDATE/DELETE
  is scoped to admins of the uploader's organizador (`archivo_es_de_mi_organizador`).
  The shared course catalog (`campos_golf`/`campo_tees`/`campo_hoyos`) can be added to and
  edited by any club's admin (shared RFEG data), but only deleted by the super-admin
  (`00000000000071_campos_borrar_solo_super_admin.sql`, mirrored in `/admin/campos`).
- `/god/*`: cross-tenant super-admin, gated by `super_admins` (`is_super_admin()` in
  Postgres, used in RLS policies), manages the `organizadores` table itself. Forced onto
  its own domain rather than any organizador's — see "Tenant resolution" above.
- Guest registration (no account) bypasses normal RLS via `src/lib/supabase/admin.ts`
  (service-role client) since there's no `auth.uid()` to authorize against — used
  specifically for the no-account signup path in
  `src/app/torneos/[slug]/inscripcion/actions.ts`. The organizer can also register players
  by hand from `/admin/torneos/[id]/inscritos` (one by one or from an Excel, for people who
  sign up by WhatsApp/phone/at the club): `inscribirJugadoresManual` checks the admin owns
  the tournament and then runs `src/lib/data/inscripcion-manual.ts` with the service-role
  client, following the same rules as the guest path (reuse the player row by licence or
  email within the organizador, never overwrite an account's data, respect the cupo unless
  forced, reactivate a cancelled inscription since `(torneo_id, jugador_id)` is unique).
  "Ya ha pagado" creates a confirmed `club` pedido; otherwise it stays pending like a web
  signup. Keep both paths in sync. The same page lets the organizer fix an entrant's data
  (`editarInscrito`: name, contact email, licence, handicap, phone, sex) on the player row and
  the inscription snapshot; a changed licence is carried to that player's other inscriptions
  and results with the old one and to this tournament's "juego con" lists, and is refused if
  another player of the organizador already has it. An account's login email is never touched. A guest with no real federated license
  can check "no tengo licencia federativa"; `generarLicenciaUnica` (`src/lib/data/jugadores.ts`)
  mints a unique `AJAG######` placeholder so `jugadores.licencia_federativa` (a partial
  unique index, `where licencia_federativa is not null`) still has a natural key for
  matching that player across future admin classification edits/imports.

### Player accounts (`jugadores`) are independent per organizador

The same person logging into two different clubs' sites gets **two separate** `jugadores`
rows (name, hándicap, licencia federativa, contact info can all differ) — `jugadores` is
unique on `(user_id, organizador_id)` and on `(licencia_federativa, organizador_id)`, not
globally. This was a migration (`0064_jugadores_independientes_por_organizador`), not the
original design: every query that resolves "the current player" must filter by
`organizador_id_actual()` in addition to `user_id`/`email`/`licencia_federativa` —
`asegurarJugadorParaUsuario()` (`src/lib/data/jugadores.ts`) does this and is the only
entry point that should be used to resolve/create the logged-in user's player row.
**Gotcha that already broke production once**: any `.eq("user_id", user.id).maybeSingle()`
without the organizador filter throws once a user has a row in more than one organizador
("multiple (or no) rows returned"); any `.update(...).eq("user_id", user.id)` without it
silently overwrites that user's data in **every** club they've played at. Grep for
`from("jugadores")` before adding a new call site and scope it.

Reads/writes against Supabase can transiently fail under load (PostgREST killing a request
thread, "Thread killed by timeout manager" in project logs); `conReintentos()`
(`src/lib/supabase/retry.ts`) retries an idempotent query 3x with backoff and is used
around the player-resolution and `/cuenta` reads for that reason — only wrap reads or
upserts with a natural key in it, never something that would duplicate data on a retry.

### The `/cuenta` account area

Player-facing profile at `/cuenta`, three tabs (Mis Datos / Mis Inscripciones / Mis
Rondas) rendered by `CuentaTabs` (`src/app/cuenta/tabs.tsx`). Each active inscription of a
tournament not yet played has a "Juego con…" editor (`juega-con-editor.tsx` →
`actualizarJuegaCon`) to set `juega_con_licencias` after registering; the tee-sheet
generator groups in both directions, so it's enough that one of the two players lists the
other. **Gotcha that already broke
production once**: `CuentaTabs` is a Client Component, but the active-tab state must be
owned *inside* it (`useState`, seeded from a `defaultTab` prop) — a Server Component like
`cuenta/page.tsx` cannot pass an event-handler prop (e.g. `onTabChange={() => {}}`) to a
Client Component; Next.js throws `"Event handlers cannot be passed to Client Component
props"` at request time (not at build time), which took down every render of `/cuenta`
until this was found. Any similar tabs/toggle component fed from a Server Component parent
must manage its own transient UI state, not receive a setter from the server.

### Domain modules under `src/lib/`

- `salidas/generar.ts` — tee-sheet group generator: balances group sizes (3-4), assigns by
  handicap or manually, and honors "quiero jugar con" requests
  (`inscripciones.juega_con_licencias`) by first computing connected-component blocks of
  players who must stay together, then packing blocks into groups. `modo_salida` is
  `consecutivo` (staggered tee times), `shotgun`, or `shotgun_silencioso` (shotgun with no
  announcement/ceremony). The generated sheet is only a starting point: in
  `/admin/torneos/[id]/salidas` (`grupos-grid.tsx`) the organizer drags players (or a
  "jugar con" block) between groups with optimistic UI, sets each group's own tee (hoyo
  1-18) and time, adds/removes groups (removing renumbers the rest, in two passes because
  `(salida_id, numero_grupo)` is unique). The generate form asks in order: format
  (consecutivo/shotgun/silencioso), then times and tees (for shotgun it suggests one tee per
  needed group, `calcularTamanosGrupos`), then how to fill groups — handicap, mixed or
  **manual**, which creates the empty groups (one per chosen tee/doubled slot in shotgun,
  `contarSlotsShotgun`) for the organizer to drag players into. Per-player selects remain as
  the touch-screen fallback, since HTML5 drag and drop doesn't work on most phones.
  Licences are always compared through `claveLicencia` (no spaces, uppercase) — players type
  "cm11xx" for "CM11XX", and an exact comparison silently broke every "jugar con". The salidas
  page computes the "jugar con" warnings live from current data (`detectarConflictos`, with
  unassigned entrants as `sinGrupo`); the stored `conflicto_*` columns are refreshed by
  `recalcularConflictosTorneo` (`src/lib/data/salidas.ts`), which only writes changed rows, in
  parallel — rewriting every row sequentially made each drag take seconds and blocked the next.
- `resultados/extraer-pdf.ts` — parses an uploaded results PDF/photo (`pdf-parse`) into
  candidate rows, fuzzy-matched against confirmed entrants
  (`src/lib/data/resultados.ts` → `emparejarConInscritos`) to prefill the manual results
  table instead of requiring the admin to retype everything.
- `clasificacion/recalcular.ts` — recomputes a league's `clasificacion_global` from scratch
  from all its tournaments' published `resultados`. A results row with no real score
  (`posicion`/`puntos`/`golpes` unfilled) or with `estado_juego` set (retirado/no
  presentado) is excluded entirely via `puntuacion.ts`'s `calcularPuntosPorTorneo`; it must
  never contribute a 0-point ranked entry. Three league scoring modes
  (`ligas_pool.modo_puntuacion`): `tabla_puntos` (points-per-finishing-position table),
  `suma_stableford` (raw Stableford points summed), or `suma_medal_handicap` (golpes −
  hándicap, lower is better). If `ligas_pool.mejores_n_torneos` is set, only the player's
  best N results count toward `clasificacion_global.puntos_totales` (the value that
  decides ranking order) — `puntos_totales_brutos` stores the uncapped sum of everything
  played, shown as a second "Mejores Resultados" column alongside "Puntos totales" only
  when a league has that cap configured (otherwise the two would just be duplicates). Both
  columns get recomputed together, from scratch, on every call — there is no "manual
  override" mode: `/admin/ligas/[id]/clasificacion` lets an admin hand-edit the table and
  round-trip it through XLS (same pattern as tournament results, below), but any edits
  made there are silently overwritten the next time a tournament in that league has
  results (re)published, since `recalcularClasificacionGlobal` always runs unconditionally
  on save/publish. That tradeoff is intentional (scope/time), not a bug — flagged clearly
  in that panel's own UI text rather than gated behind a schema flag.
- `pagos/index.ts` — payment method abstraction; only Bizum (manual, admin-confirmed) is
  implemented today, kept separate so another provider can be added without touching
  registration flow code.
- `handicap/calculo.ts` — WHS-style hándicap de juego, resultado neto, puntos Stableford
  and score differential, driven by a tee's CR/Slope/Par (either from the RFEG catalog,
  `campo_tees`, or typed by hand). `tee-color.ts` maps a tee's name (BLANCAS/AMARILLAS/
  ROJAS...) to the real white/yellow/red bar color shown next to it in the picker and in
  `/admin/campos`, matching the physical scorecard.
- `data/economia.ts` — per-tournament and per-organizador income/expense summary.
  Registration income is **never** stored as a row — it's computed live from confirmed
  `inscripciones` so it can't drift from their actual state; everything else (club fees,
  catering, sponsorship, or registration income collected outside the platform) is a manual
  `movimientos_economicos` row entered via `/admin/economia`, categorized through
  `economia/categorias.ts`. Gated per organizador by `configuracion` (`economia_activa`).
- `data/configuracion.ts` — thin wrapper over the generic `configuracion` table
  (`clave`/`valor`/`organizador_id`, upserted on `(organizador_id, clave)`): the pattern for
  any single per-organizador setting (Bizum number, WhatsApp phone, extra categories,
  economía on/off) instead of adding a column to `organizadores` for each one. A tournament
  opts into WhatsApp-managed registration via its own `torneos.gestion_whatsapp` boolean
  (shows a red notice + the configured phone on its registration form instead of/alongside
  the normal flow); its registration income then has to be entered by hand in that
  tournament's Economía, same as any other off-platform income.
- `email/index.ts` — all outbound mail goes through nodemailer using one shared SMTP
  account (`SMTP_HOST/PORT/USER/PASSWORD/FROM` env vars — sending silently returns `false`
  if any are missing, checked by callers to warn admins rather than claim success). The
  visible sender **name** and reply-to are personalized per organizador
  (`OrganizadorEmailInfo`), but the envelope address stays the one verified SMTP account —
  most providers reject/spam-flag a From address outside the authenticated domain, so
  don't try to send "as" an arbitrary organizador's own address without a real per-tenant
  SMTP credential. Mass notices ("ya están los horarios / la clasificación",
  `enviarEmailAvisoPublicacion` via `src/lib/data/avisos.ts`) go as one generic email in BCC
  batches of 50, never one send per player (a server action would time out with a full
  field) and never with recipients visible to each other. They are opt-in per publish: a
  checkbox next to publishing tee times or the classification, pre-ticked only the first
  time so a correction-and-republish doesn't re-mail everyone.

### Tournament results & standings

Results have two independent input paths that converge on the same `resultados` table:
manual entry (`src/app/admin/torneos/[id]/resultados/resultados-form.tsx`) and PDF/photo
upload + parsing. For a normal tournament the admin picks one (`ClasificacionGeneralToggle`);
for a tournament in a liga/pool both are shown at once — the PDF/photo is what players see,
the table (prefilled from the PDF) is what feeds the league, since `recalcular.ts` only reads
published `resultados` rows, never documents. The manual table also supports round-tripping through XLSX (download
current rows, edit offline, re-upload to bulk-update by `licencia_federativa`) — useful
when scoring happens away from a reliable connection. A tournament's `formato_puntuacion`
(stableford/medal_play/mejor_bola/scramble/matchplay) plus `modo_juego`
(individual/parejas — constrains which formats are offered together in the admin form)
decides whether the scoring column is Stableford points (higher wins) or strokes/golpes
(lower wins); classification generation breaks ties by handicap in the direction that
matches the format (lowest handicap wins Stableford ties, highest wins stroke-play ties),
computed per handicap category when the tournament defines categories.

The classification's categories (`resultados.categoria`, `resultados_pdf_uploads.categoria`,
plain text since migration 074) are **the tournament's own categories** — the names of its
`premios` categories ("Categoría Hombre"/"Categoría Mujer", "Primera"/"Segunda"/"Scratch"...),
or a single "Categoría Única" when it has none — never a fixed list. The admin table, the
XLS import, the PDF uploader and both server actions only accept those
(`src/lib/resultados/categorias.ts`). Each player starts in the first one matching their sex
(by the category's name) and then handicap range; generic ones ("Otros", "Scratch") only if
nothing else fits. Rows saved before 074 hold the old fixed keys (`primera`, `segunda`,
`unica`...): they still display with their old label and are mapped to the equivalent
tournament category when the classification is edited and saved again. The public
`/torneos/[slug]/clasificacion` page does the same mapping on read and shows one tab per
tournament category (an empty one too if it's by sex or handicap range, so the split is
visible), renumbering positions within each category.

The manual results table derives `posicion` itself: as soon as a publication category has
scores, positions come from them (same tie-break as above) and the input is `readOnly`; only
a category with no scores at all (e.g. rows read from a PDF with just positions) keeps
hand-typed positions. Publishing the table also auto-fills the honor board
(`src/lib/premios/sugerir-ganadores.ts`): each category prize gets the winner deduced from
the scores, respecting the category's handicap range, damas/caballeros in its name and the
place in the prize name ("1er", "2da", "segunda"...), but only for prizes still empty —
never over a winner the organizer chose. Per-hole prizes, Scratch in Stableford and Senior
have no data and stay manual. Whether one player may win several category prizes is the
tournament's `premios_acumulables` option, a checkbox next to "Publicar clasificación";
when off, a player who already won is skipped and the prize goes to the next one, in the
order the categories were configured. `premios_auto_claves` lists the `premios_ganadores`
keys the platform filled: republishing recomputes only those (so changing the option takes
effect), and saving the honor-board form keeps a key automatic only if it still holds the
suggested winner — any other value is the organizer's and is never touched again.

A tournament's prize structure has two independent shapes in `torneos`: `premios` (an
array of handicap-range categories, each with its own prize list) and `premios_hoyo`
(flat list of per-hole prizes like longest drive / closest-to-pin, no handicap category).
Both feed into `premios_ganadores` (a single JSONB map) with different key schemes
(`{categoryIndex}-{prizeIndex}` vs `hoyo-{index}`) — don't conflate them.

`resultados.estado_juego` (`retirado`/`no_presentado`/`null`) marks a player who didn't
finish. In the manual results form this forces the Stableford points cell to show `"0"`
(golpes-based formats are left blank — there's no sensible zero-equivalent), but that's
purely a display convenience: `calcularPuntosPorTorneo` checks `estado_juego` first and
always returns `null` for these rows regardless of the stored value, so they never count
as a real 0-point league result. **Gotcha**: an `<input>` in a dynamic per-row admin table
must use `readOnly`, never `disabled`, if the intent is "visually locked but must still
submit" — a `disabled` field is excluded from `FormData` entirely, and since these forms
read parallel arrays via `formData.getAll(name)` zipped by index across same-named inputs
per row, one disabled row silently shifts every subsequent row's values onto the wrong
player. This bit the results form once already; it's a live trap for any similar
dynamic-table form in this codebase (e.g. the league classification admin panel).

### Admin panel layout

The `/admin` menu (`src/components/admin/menu-admin.tsx`, groups built in `admin/layout.tsx`)
has five groups — Inicio, Torneos (Mis torneos, Crear torneo, Ligas y Pool), Personas
(Jugadores, Mensajes y consultas, Equipo organizador), Dinero (Pagos por confirmar, Pérdidas y
ganancias) and Mi club (Datos, pagos y legal, Patrocinadores, Campos, Manual) — with pending
counters from `contarPendientesAdmin` (`src/lib/data/avisos-admin.ts`). Each tournament has a
**ficha** at `/admin/torneos/[id]`: `[id]/layout.tsx` renders the shared header (name, date,
estado, Visualizar pantalla, Compartir) and the tabs (`pestanas-torneo.tsx`): Resumen
(`[id]/page.tsx`, the five steps with their state), Cartel y datos (`editar`), Inscritos y pagos
(`inscritos` + `pagos`, with sub-tabs), Horarios (`salidas`), Clasificación (`resultados`),
Pérdidas y ganancias (`economia`, moved from `/admin/economia/[torneoId]`, which now
redirects) and Compartir. Subpages must not repeat a page title or a "← Torneos" link — the
layout already provides them. A new per-tournament section is a new tab, not a button in the
tournaments list.

A tournament's estado is changed in place with `EstadoRapido`
(`src/components/admin/estado-rapido.tsx`, action `cambiarEstadoTorneo`) on each card and in the
ficha header. Admin labels live in `src/lib/torneos/estado.ts`: Borrador, Abierto (`publicado`),
Completo (`cerrado`), Disputado (`finalizado`), Cancelado. The card is not wrapped in a link
(a `<select>` can't sit inside one): the link is an overlay and the selector sits above it.

`TorneoForm` is a four-step wizard when creating (no `torneo` prop) and one long form when
editing. Hidden steps stay mounted so every field reaches the `FormData`; a new field goes
inside one of the `Seccion` blocks. It submits through `onSubmit` + `startTransition`, not
`action={...}`, because React resets a form after its action, which wiped everything typed
when the server returned an error.

### "Visualizar pantalla" (preview of what players see)

Every admin section that publishes something to players has a `VisualizarPantalla` button
(`src/components/admin/visualizar-pantalla.tsx`) opening the public page in a new tab:
torneos list/edit/inscritos → `/torneos/[slug]`, salidas → `/torneos/[slug]/salidas`,
resultados → `/torneos/[slug]/clasificacion`, ligas → `/clasificaciones/[slug]`,
patrocinadores → `/patrocinadores`, configuración → `/aviso-legal`. Add one to any new
publishing section. With `vistaPrevia` it appends `?vista_previa=1`: the public salidas and
clasificación pages then also show draft data (salida in `borrador`, resultados/PDFs in
`preview`) **only** when `getUsuarioAdmin()` is set (RLS already limits drafts to that
organizador's admins), under an `AvisoVistaPrevia` banner saying whether it's published yet.

### Legal, cookies, SEO & antispam

- Legal pages (`/aviso-legal`, `/privacidad`, `/cookies`, `/terminos`) are tenant-aware via
  `obtenerTitularLegal()` (`src/lib/legal.ts`): on the platform domain the titular is AfterGolf;
  on a club's domain it's that organizador, with razón social/NIF/domicilio taken from the
  `datos_legales` key in `configuracion` (edited in `/admin/configuracion`). The texts are
  generic templates — have them reviewed legally before relying on them.
- Analytics (own `VisitTracker`, Vercel Analytics, Speed Insights) is mounted **only after
  cookie consent**, via `GestorCookies` (`src/components/legal/gestor-cookies.tsx`); the choice
  lives in localStorage (`src/lib/consentimiento-cookies.ts`, 12-month validity). Don't mount
  any new tracking script directly in the layout — put it behind that consent check.
- `sitemap.ts`/`robots.ts` are built per request from the `Host` (one sitemap per tenant domain).
- Public forms use `<CamposAntispam />` (honeypot + load timestamp) checked server-side with
  `esEnvioSospechoso()` (`src/lib/antispam.ts`) — add both to any new public form.

### Database & migrations

`supabase/migrations/*.sql` is the source of truth for schema, applied in numeric-prefix
order; there's no local Postgres — changes are made directly against the hosted Supabase
project via MCP tools (`apply_migration` for DDL, `execute_sql` for one-off data fixes),
and the same SQL is saved into `supabase/migrations/` for history/reproducibility rather
than relying on `supabase db push`. `src/types/database.ts` is a **hand-maintained**
TypeScript mirror of the schema (not generated) — update it in the same change as any
migration that adds/renames a column or table.

**Data API grants (since 2026-10-30):** Supabase no longer auto-grants Data API access to
*new* tables in `public` — without an explicit grant, supabase-js/PostgREST returns
"permission denied". Every migration that creates a table (or view) in `public` must include
`grant all on table public.<tabla> to anon, authenticated, service_role;` (plus
`grant all on sequence ...` for any serial/identity sequence it creates). RLS still decides
what each role can actually do. Existing objects got this in
`00000000000069_data_api_grants.sql` (a no-op on production, kept so a `db reset` or preview
branch works). There is no `schema.sql` — migrations are the only schema source. Through the
Supabase MCP, `DROP ...` statements wait for an interactive confirmation (the call times out
after 60s when nobody answers): prefer `alter policy` / `create or replace trigger`.

RLS is the actual authorization boundary; `getUsuarioAdmin()`/`is_admin()`/
`is_super_admin()` gate app-level convenience checks on top of it, not instead of it.
