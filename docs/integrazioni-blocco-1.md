# Integrazioni blocco 1

LegaCalcioStudenti espone il lato mittente verso lcs-pass e il lato lettura/webhook verso leonessa-app. Tutto resta spento finché i flag non valgono esattamente `true`.

## Flag e variabili (solo nomi)

- `LCS_PASS_SYNC_ENABLED`
- `LEONESSA_S2S_ENABLED`
- `LEONESSA_WEBHOOKS_ENABLED`
- `LCS_PASS_BASE_URL`
- `LCS_PASS_HMAC_SECRET`
- `LCS_S2S_HMAC_SECRETS_JSON`
- `LEONESSA_WEBHOOK_URL`
- `LEONESSA_WEBHOOK_HMAC_SECRET`

Nessun valore va nel repo. I flag spenti non fanno chiamate HTTP: le righe outbox restano `skipped_disabled`.

## HMAC

Stesso schema di lcs-pass: `timestamp.nonce.METHOD.pathWithQuery.sha256hex(rawBody)`, header `x-lcs-service-id`, `x-lcs-timestamp`, `x-lcs-nonce`, `x-lcs-signature`. Skew 300 s, nonce monouso 660 s.

- Verso lcs-pass: service id `lega-calcio-studenti`, body massimo 64 KiB sul PUT giornate.
- In ingresso da leonessa-app: service id `leonessa-app`, segreti in `LCS_S2S_HMAC_SECRETS_JSON` con `current` e `previous`.
- Webhook verso leonessa-app: stessa firma, chiave distinta.

## lcs-pass

`PUT {LCS_PASS_BASE_URL}/api/v1/matchdays/{matchdayId}` con snapshot della giornata e delle finestre non annullate. Mai partite, mai giocatori. Bozze, giornate senza `editionId` o senza finestre non partono per la prima volta. Una giornata già messa in outbox che torna in bozza, perde le finestre, perde l'editionId o viene eliminata parte come `CANCELLED`.

All'accensione, «Invia arretrati» manda solo l'ultima versione per giornata. Le altre `skipped_disabled` diventano `superseded`.

## leonessa-app

GET `/api/v1/competitions`, `.../matchdays`, `.../matches`, `/api/v1/matches/{id}`, `.../live`, `.../standings`, `.../stats`. Solo coppe `published`. `Cache-Control: no-store`. Nessun identificativo di giocatore né numero di maglia nei payload nuovi.

Webhook `POST {LEONESSA_WEBHOOK_URL}`: `schedule.updated`, `match.started|event|status|finished`, `matchday.closed`, `match.deleted`, `competition.deleted`, `competition.unpublished`. `eventId` = id riga outbox.

`POST /api/v1/live/commands` risponde sempre `503 INTEGRATION_DISABLED` in questo blocco, anche con firma valida. La console admin resta l'unico ingresso live.

## Outbox

Nessun cron. Invio immediato dopo l'azione, retry su azione admin successiva, comando live della console o pulsanti in `/admin/integrazioni` (solo admin). Lo staff città vede la coda delle proprie città, risalendo da aggregato a competizione. I retry ripetono gli stessi byte, con nonce e timestamp nuovi.

## Privacy

I payload nuovi non contengono `name`, `playerName`, `publicationConsent`, foto, `playerId`, `assistPlayerId`, `playerOutId`, numeri di maglia. Le API pubbliche esistenti, incluso `publicPlayerName`, non cambiano in questo blocco.
