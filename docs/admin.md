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
- `staff_citta`: solo le città assegnate
- `refertista`: solo partite delle città assegnate

## Diretta (`/admin/live`)

Pannello telefono per lo staff a bordo campo. Nessuna variabile extra.

1. Assegna la città al refertista da **Utenti**.
2. In **Coppe** imposta i minuti per tempo (default 25 + 10 di supplementari).
3. In **Fasi** di eliminazione spunta supplementari e/o rigori.
4. Apri **Diretta**: vedi le partite di oggi (fuso `Europe/Rome`) e quelle già `live`.
5. Sulla partita: Avvio, Intervallo, Ripresa, Fine. Gli eventi (gol, autogol, rigore, cartellini, cambio, nota) restano in coda se la rete cade e partono al ritorno, senza duplicati.
6. Solo un admin può riaprire una partita chiusa. La card social è `/partite/{id}/opengraph-image`.

Il refertista non vede le partite di altre città. Dettagli in `docs/live-architecture.md`.

## Abbonamenti (`/admin/abbonamenti`)

1. Scegli la coppa e aggiungi le serate a listino: data, fase, prezzo in cassa. Le serate «Gironi» sono comprese nel pass.
2. Imposta il pass: prezzo, fine vendita, tetto per il titolare dal play-off. Spunta «In vendita».
3. In cassa: nome ed email, il pass nasce attivo e parte l’email con stampa, Google Wallet e link all’area.
4. Al cancello: **Verifica pass** (anche per il refertista). Dice «Entra», l’importo da incassare oppure «Non valido».

La pagina pubblica è `/competizioni/{slug}/abbonamenti`; i titolari ritrovano i pass su `/area` con un link via email.

Per la vendita online:

- `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`. Il webhook è `/api/stripe/webhook` con gli eventi `checkout.session.completed`, `checkout.session.async_payment_succeeded` e `charge.refunded`.
- Senza queste variabili la pagina dice che il pass si prende in cassa.

Per Google Wallet (facoltativo):

- `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_CLIENT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY` (chiave del service account, con `\n` al posto degli a capo).
- Senza queste variabili il pulsante Wallet non compare e restano email e stampa.

## Variabili su Vercel

Imposta su Production e Preview:

- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED`
- `AUTH_SECRET`
- `AUTH_URL` (`https://www.legacalciostudenti.com` in produzione)
- `RESEND_API_KEY`
- `AUTH_FROM_EMAIL`
- `BLOB_READ_WRITE_TOKEN`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (vendita online dei pass)
- `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_CLIENT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY` (facoltative)

Non modificare dominio, DNS o protezione del progetto da qui: copia le variabili nel pannello Vercel.
