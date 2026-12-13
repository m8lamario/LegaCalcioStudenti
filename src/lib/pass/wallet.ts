import { createSign } from "node:crypto";
import { getAppUrl } from "@/lib/env";
import { formatPassCode } from "@/lib/pass/code";
import { formatEuro } from "@/lib/pass/pricing";

type WalletConfig = { issuerId: string; clientEmail: string; privateKey: string };

function walletConfig(): WalletConfig | null {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID;
  const clientEmail = process.env.GOOGLE_WALLET_CLIENT_EMAIL;
  const privateKey = process.env.GOOGLE_WALLET_PRIVATE_KEY?.replaceAll("\\n", "\n");
  if (!issuerId || !clientEmail || !privateKey) return null;
  return { issuerId, clientEmail, privateKey };
}

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString("base64url");
}

function absolute(path: string) {
  return /^https?:\/\//.test(path) ? path : new URL(path, getAppUrl()).toString();
}

function localized(value: string) {
  return { defaultValue: { language: "it-IT", value } };
}

/**
 * Link «Aggiungi a Google Wallet»: classe generica per coppa, oggetto per titolare,
 * QR con lo stesso codice del pass stampato. `null` se le credenziali non ci sono.
 */
export function buildWalletSaveUrl({
  code,
  holderName,
  competition,
  capCents,
}: {
  code: string;
  holderName: string;
  competition: { slug: string; name: string; logo: string | null };
  capCents: number | null;
}) {
  const config = walletConfig();
  if (!config) return null;

  const classId = `${config.issuerId}.lcs-pass-${competition.slug.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}`;
  const objectId = `${config.issuerId}.pass-${code}`;
  const coverage = capCents != null
    ? `Gironi inclusi. Dal play-off paghi al massimo ${formatEuro(capCents)} a serata.`
    : "Gironi inclusi. Dal play-off l'ingresso si paga in cassa.";

  const genericObject = {
    id: objectId,
    classId,
    state: "ACTIVE",
    cardTitle: localized(competition.name),
    subheader: localized("Pass gironi"),
    header: localized(holderName),
    hexBackgroundColor: "#1a1a1a",
    ...(competition.logo
      ? {
          logo: {
            sourceUri: { uri: absolute(competition.logo) },
            contentDescription: localized(competition.name),
          },
        }
      : {}),
    barcode: { type: "QR_CODE", value: code, alternateText: formatPassCode(code) },
    textModulesData: [{ id: "copertura", header: "Copertura", body: coverage }],
    linksModuleData: {
      uris: [{ id: "pass", uri: absolute(`/pass/${code}`), description: "Il pass sul sito" }],
    },
  };

  const claims = {
    iss: config.clientEmail,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [getAppUrl()],
    payload: {
      genericClasses: [{ id: classId }],
      genericObjects: [genericObject],
    },
  };

  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(JSON.stringify(claims))}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(config.privateKey);
  return `https://pay.google.com/gp/v/save/${unsigned}.${base64url(signature)}`;
}
