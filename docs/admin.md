# Gestionale LCS

Il sito pubblico legge i contenuti da Neon Postgres. `/admin` è il gestionale.

## Setup locale

1. Le variabili Neon arrivano con `neon deploy` in `.env.local`.
2. Aggiungi in `.env.local`:
   - `AUTH_SECRET` (stringa lunga casuale)
   - `AUTH_URL` (`http://localhost:3000` in locale)
   - `RESEND_API_KEY` (senza questa chiave, in locale il link magico viene scritto nei log del server)
   - `BLOB_READ_WRITE_TOKEN` (solo per upload immagini)
3. Applica schema e dati:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npx tsx scripts/create-admin.ts tua@email "Mario"
```

4. Avvia `npm run dev` e apri `/admin/login`.

## Login magico

- Accedono solo email già presenti in `users`.
- La scheda di login resta su “Controlla la tua email” e interroga lo stato ogni 2 secondi.
- Il link apre `/admin/login/confirm`, conferma il token e **non** crea la sessione.
- La sessione nasce solo nella scheda originale.

## Ruoli

- `admin`: tutto
- `staff_citta`: solo le città assegnate (giornate, coda integrazioni della propria città, contenuti)
- `refertista`: partite e live delle città assegnate; può assegnare partite a una giornata, non crea giornate

## Giornate (`/admin/giornate`)

Numerazione libera, indipendente dalle date. Finestre con orari reali di varco e staff. Access policy derivata dalla fase (`group` → gratis, `knockout` → a pagamento). Senza `editionId` sulla coppa o senza finestre la giornata non viene inviata a lcs-pass. Le partite senza giornata restano in «Da assegnare».

## Integrazioni (`/admin/integrazioni`)

Mostra solo acceso/spento dei flag, senza segreti. Lo staff città vede solo le righe outbox delle proprie città. I pulsanti «Riprova invii falliti» e «Invia arretrati» sono riservati all'admin. Dettagli Blocco 1 in `docs/integrazioni-blocco-1.md`; Blocco 4 (import rose, account giocatore, canali Leonessa, cron orario outbox) in `docs/integrazioni-blocco-4.md`.

## Import rose (`/admin/import-rose`)

Riservato all'admin. Bloccato se `PIATTAFORMA_LCS_EVENTS_ENABLED` o `PIATTAFORMA_LCS_IMPORT_ENABLED` non sono `true`. Preview, mappatura squadre, ack a chunk di 100, riconciliazione post-ack, unack con cancellazione dati personali, riconciliazione manuale da piattaforma-lcs.

## Area giocatore (`/area-giocatore`)

Login magic link isolato dal gestionale (`lcs_player_session`). Flag `PLAYER_ACCOUNTS_ENABLED`. Il cookie giocatore non apre `/admin`.

## Mapping staff Leonessa

In `/admin/integrazioni`: 1:1 tra `leonessaStaffId` e utente locale con gestione partite, etichetta opzionale, revoca.

## editionId

Campo manuale sulla coppa. Serve a lcs-pass. Non si modifica dopo il primo invio di una giornata di quel torneo.

## Diretta (`/admin/live`)

Pannello telefono per lo staff a bordo campo. Nessuna variabile extra.

1. Assegna la città al refertista da **Utenti**.
2. In **Coppe** imposta i minuti per tempo (default 25 + 10 di supplementari).
3. In **Fasi** di eliminazione spunta supplementari e/o rigori.
4. Apri **Diretta**: vedi le partite di oggi (fuso `Europe/Rome`) e quelle già `live`.
5. Sulla partita: Avvio, Intervallo, Ripresa, Fine. Gli eventi (gol, autogol, rigore, cartellini, cambio, nota) restano in coda se la rete cade e partono al ritorno, senza duplicati.
6. Solo un admin può riaprire una partita chiusa. La card social è `/partite/{id}/opengraph-image`.

Il refertista non vede le partite di altre città. Dettagli in `docs/live-architecture.md`.

## Variabili su Vercel

Imposta su Production e Preview:

- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED`
- `AUTH_SECRET`
- `AUTH_URL` (`https://www.legacalciostudenti.com` in produzione)
- `RESEND_API_KEY`
- `AUTH_FROM_EMAIL`
- `BLOB_READ_WRITE_TOKEN`
- `PIATTAFORMA_LCS_BASE_URL`
- `PIATTAFORMA_LCS_S2S_SECRET`
- `PIATTAFORMA_LCS_S2S_KEY_ID`
- `PIATTAFORMA_LCS_EVENTS_ENABLED`
- `PIATTAFORMA_LCS_IMPORT_ENABLED`
- `PLAYER_ACCOUNTS_ENABLED`
- `PLAYER_PROFILES_ENABLED`
- `LEONESSA_ROSTER_S2S_ENABLED`
- `LEONESSA_LIVE_COMMANDS_ENABLED`
- `LEONESSA_STAFF_LIVE_S2S_ENABLED`
- `LEONESSA_FANTASY_S2S_ENABLED`
- `OUTBOX_RETRY_CRON_ENABLED`
- `CRON_SECRET`

**Nota legale obbligatoria:** prima di attivare `LEONESSA_STAFF_LIVE_S2S_ENABLED` e `LEONESSA_FANTASY_S2S_ENABLED` (spenti fino all'attivazione del Blocco 5), il testo legale definitivo dei consensi su piattaforma-lcs deve coprire esplicitamente l'uso dei dati nel Fantasy e nelle votazioni in app. Il canale Fantasy copre sia il Fantasy sia le votazioni.

Non modificare dominio, DNS o protezione del progetto da qui: copia le variabili nel pannello Vercel. Nomi dei flag Blocco 4: vedi `docs/integrazioni-blocco-4.md`. Mai valori dei segreti nel repo.
