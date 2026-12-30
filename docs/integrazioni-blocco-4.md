# Integrazioni blocco 4

Import rose da `piattaforma-lcs`, account giocatore isolato, profili pubblici, canali S2S verso `leonessa-app` e retry outbox. **Tutti i flag restano spenti di default** (`=== "true"` per accendere). Nessun valore segreto va nel repo o nelle schermate admin.

**Nota legale obbligatoria:** il testo definitivo dei consensi su `piattaforma-lcs` deve coprire esplicitamente l'uso dei dati nel Fantasy e nelle votazioni in app. Senza quella copertura i canali `LEONESSA_FANTASY_S2S_ENABLED` non vanno accesi.

## Flag e variabili (solo nomi)

Flag nuovi (default off):

- `PIATTAFORMA_LCS_EVENTS_ENABLED`
- `PIATTAFORMA_LCS_IMPORT_ENABLED`
- `PLAYER_ACCOUNTS_ENABLED`
- `PLAYER_PROFILES_ENABLED`
- `LEONESSA_ROSTER_S2S_ENABLED` (serve anche `LEONESSA_WEBHOOKS_ENABLED` per roster/player/webhook privacy)
- `LEONESSA_LIVE_COMMANDS_ENABLED`
- `LEONESSA_STAFF_LIVE_S2S_ENABLED`
- `LEONESSA_FANTASY_S2S_ENABLED`
- `OUTBOX_RETRY_CRON_ENABLED`

Variabili (solo nomi):

- `PIATTAFORMA_LCS_BASE_URL`
- `PIATTAFORMA_LCS_S2S_SECRET` (fallback `PIATTAFORMA_LCS_HMAC_SECRET`)
- `PIATTAFORMA_LCS_S2S_KEY_ID` (override di `x-lcs-service-id` in uscita; default `lega-calcio-studenti`)
- `LCS_S2S_HMAC_SECRETS_JSON` (chiavi inbound `leonessa-app` e `piattaforma-lcs`)
- `BLOB_READ_WRITE_TOKEN`
- `RESEND_API_KEY`
- `AUTH_FROM_EMAIL`
- `CRON_SECRET`
- `LEONESSA_WEBHOOK_URL`
- `LEONESSA_WEBHOOK_HMAC_SECRET`

L'import di nuove rose è bloccato in UI e server se `PIATTAFORMA_LCS_EVENTS_ENABLED` o `PIATTAFORMA_LCS_IMPORT_ENABLED` non sono `true`.

## Client verso piattaforma-lcs

Prefisso reale `/api/s2s/lega-calcio-studenti/` (contratto Blocco 3):

- `GET /editions`
- `GET /editions/:editionId/teams`
- `GET /roster` (`editionId`, `teamId`, `includeStaff`, cursore, limit max 100)
- `POST /roster/import-ack` e `POST /roster/import-unack` (max 100 members per chiamata; il client spezza in chunk)
- `POST /account-links/match`, `otp/request`, `otp/verify`
- `GET /account-links/status`, `POST /account-links/unlink`

HMAC come Blocco 1: `timestamp.nonce.METHOD.pathWithQuery.sha256hex(body)`, service id `lega-calcio-studenti`.

## Flusso import (`/admin/import-rose`)

1. Selezione competizione locale + `editionId`.
2. Preview raggruppata per squadra piattaforma, mappatura a team locale o creazione con `external_team_id`.
3. Scrittura giocatori con `visibility_hold = true`.
4. `import-ack` a chunk di 100.
5. Rilettura `GET /roster` (chiusura race post-ack): consensi/revoche nella finestra preview→ack, poi `visibility_hold = false` solo se ancora eligible. Versione più alta già applicata da eventi inbound non viene sovrascritta.
6. Cache immediata (`revalidateTag(..., { expire: 0 })`) e webhook `roster.updated` / `player.visibility_updated` se i flag Leonessa privacy sono accesi.

Rimozione manuale: `import-unack` poi cancellazione immediata dei dati personali (nome, foto Blob con coda `pending_blob_deletions` se `del()` fallisce, link account, cache, webhook `player.erased`). Restano solo eventi partita anonimi.

Riconciliazione manuale per squadra/edizione: rilegge `GET /roster` e allinea sospensioni, consensi, scuole/iscrizioni sparite (mitiga il gap `schoolLifecycle` di piattaforma-lcs). Nessun sync periodico.

## Area giocatore (`/area-giocatore`)

Cookie `lcs_player_session` (HttpOnly, SameSite=Lax, Secure in produzione), tabelle dedicate, mai `users`/`sessions` admin. Il cookie giocatore non apre `/admin/*`; il cookie admin non apre l'area giocatore.

Magic link via Resend, rate limit per email e per IP (memoria + righe `player_login_requests`). Risposta sempre generica.

Dopo la verifica email: `POST /account-links/match`. Fallback OTP sulla iscrizione importata (etichetta mascherata). Unlink locale `revoked` + chiamata unlink piattaforma + webhook `player.visibility_updated` (non esiste più `account.link_revoked`).

Preferenze default tutte false (`showPublicProfile`, `showStats`, `showPhoto`). Nessun `allow_channels`. Salvataggio: bump `players.version`, invalidazione immediata, webhook visibility.

Foto: JPEG/PNG/WebP (magic bytes, no SVG), max 2 MiB, strip EXIF, upload Vercel Blob, `del()` con retry su `pending_blob_deletions`.

## Profilo pubblico `/giocatori/[playerId]`

Visibile solo con `PLAYER_PROFILES_ENABLED` e `PIATTAFORMA_LCS_EVENTS_ENABLED`, e solo se `resolvePublicPlayerView(...).profileAllowed`. Altrimenti `notFound()`. Nessuna PII in metadata se il profilo non è consentito. Link dalla rosa pubblica solo in quel caso.

## Canali S2S leonessa-app

Stesso HMAC del Blocco 1. `Cache-Control: no-store`. Solo coppe `published`.

- `GET /api/v1/competitions/:competitionId/roster`
- `GET /api/v1/players/:playerId` (200 anche se `profileAllowed=false`; 404 solo se non attivo/non pubblicato)
- `GET /api/v1/matches/:matchId/live`: se roster S2S è acceso, `playerId`/`assistPlayerId`/`playerOutId` omessi per gli importati con `statsAllowed=false`
- `POST /api/v1/account-links/players` body `{ externalUserId }` (mai in URL)
- Staff live (`LEONESSA_STAFF_LIVE_S2S_ENABLED`): `POST /api/v1/staff/matches/:matchId/authorize|roster` con mapping 1:1 `leonessa_staff_actors` + `canManageMatches`. Display operativo `"Nome C."` o nome completo se `fullSurnameAllowed`, indipendente da `publicProfileAllowed`. Mai foto/email.
- Fantasy (`LEONESSA_FANTASY_S2S_ENABLED`): roster ed eventi con ID opachi, senza nomi né foto, anche se `statsAllowed=false`
- `POST /api/v1/live/commands`: `clientMutationId`, `expectedVersion`, `409 VERSION_CONFLICT` / `MATCH_LOCKED` / `IDEMPOTENCY_CONFLICT`, chiave `lns:` + SHA-256, verifica squadre, audit con `leonessaStaffId`

Webhook privacy: `roster.updated`, `player.visibility_updated`, `player.erased`. `player.erased` parte anche per coppe non pubblicate. Cron `GET /api/jobs/outbox-retry` (`0 * * * *`, Bearer `CRON_SECRET`) ritenta solo outbox fallite/pending e `pending_blob_deletions`.
