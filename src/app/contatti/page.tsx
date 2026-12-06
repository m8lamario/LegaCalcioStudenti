import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  getCompetitionHref,
  leagueContactEmail,
  sortByLocalCompetitionOrder,
  type ContactChannel,
} from "@/data/homeData";
import { getHomePageContent } from "@/lib/queries/site";
import { pageMetadata } from "@/lib/seo";
import { ContactForm } from "./ContactForm";
import styles from "./page.module.css";

export const metadata: Metadata = pageMetadata({
  title: "Contatti — Lega Calcio Studenti",
  description:
    "Email delle coppe cittadine e recapiti del circuito Lega Calcio Studenti: collaborazioni, privacy, sede, WhatsApp e Instagram.",
  path: "/contatti",
});

const LEGAL_IDS = new Set(["privacy", "pec", "sede"]);

export default async function ContactsPage() {
  const { contactChannels, competitions } = await getHomePageContent();
  const cups = sortByLocalCompetitionOrder(competitions);
  const { reach, legal } = splitChannels(contactChannels);

  return (
    <section className={styles.page} aria-labelledby="contatti-heading">
      <div className="lcs-container">
        <header className={styles.intro}>
          <div className={styles.eyebrowRow}>
            <span className={styles.sidelineTick} aria-hidden="true" />
            <span className={styles.eyebrow}>Lega Calcio Studenti</span>
          </div>
          <h1 id="contatti-heading" className={styles.title}>
            <span>I </span>
            <span className={styles.titleScript}>Contatti</span>
          </h1>
          <p className={styles.lead}>
            Per una coppa cittadina scrivi all&apos;organizzazione locale. Per il circuito,
            le collaborazioni e la privacy usa i recapiti nazionali.
          </p>
        </header>

        <section className={styles.block} aria-labelledby="coppe-heading">
          <div className={styles.blockHead}>
            <div className={styles.eyebrowRow}>
              <span className={styles.sidelineTick} aria-hidden="true" />
              <span className={styles.eyebrow}>La tua città</span>
            </div>
            <h2 id="coppe-heading" className={styles.blockTitle}>
              <span>Le </span>
              <span className={styles.titleScript}>coppe</span>
            </h2>
            <p className={styles.blockLead}>
              Iscrizioni, campi e calendario: ogni coppa ha la propria email.
            </p>
          </div>

          <ul className={styles.cups}>
            {cups.map((cup) => {
              const email = leagueContactEmail(cup.slug);
              return (
                <li key={cup.id} className={styles.cup}>
                  <div className={styles.cupTop}>
                    {cup.logo ? (
                      <Image
                        src={cup.logo}
                        alt=""
                        width={56}
                        height={56}
                        className={styles.cupLogo}
                      />
                    ) : null}
                    <div className={styles.cupIdentity}>
                      {cup.city ? <span className={styles.cupCity}>{cup.city}</span> : null}
                      <h3 className={styles.cupName}>{cup.name}</h3>
                    </div>
                  </div>
                  <a className={styles.cupMail} href={`mailto:${email}`}>
                    {email}
                  </a>
                  <Link className={styles.cupPage} href={getCompetitionHref(cup.slug)}>
                    <span>Apri la coppa</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.block} aria-labelledby="circuito-heading">
          <div className={styles.circuit}>
            <div>
              <div className={styles.blockHead}>
                <div className={styles.eyebrowRow}>
                  <span className={styles.sidelineTick} aria-hidden="true" />
                  <span className={styles.eyebrow}>Lega Calcio Studenti</span>
                </div>
                <h2 id="circuito-heading" className={styles.blockTitle}>
                  <span>Il </span>
                  <span className={styles.titleScript}>circuito</span>
                </h2>
                <p className={styles.blockLead}>
                  Collaborazioni, privacy e sede della lega. Il modulo arriva a
                  marketing@estudentsleague.com.
                </p>
              </div>

              {contactChannels.length > 0 ? (
                <div className={styles.groups}>
                  {reach.length > 0 ? (
                    <ChannelGroup label="Scrivi" channels={reach} />
                  ) : null}
                  {legal.length > 0 ? (
                    <ChannelGroup label="Sede e privacy" channels={legal} />
                  ) : null}
                </div>
              ) : (
                <p className={styles.notice}>
                  I recapiti ufficiali non sono ancora pubblicati su questo sito.
                </p>
              )}
            </div>

            <div className={styles.formPanel}>
              <h3 className={styles.formTitle}>Un messaggio</h3>
              <ContactForm />
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}

function ChannelGroup({
  label,
  channels,
}: {
  label: string;
  channels: ContactChannel[];
}) {
  return (
    <div className={styles.group}>
      <h3 className={styles.groupLabel}>{label}</h3>
      <ul className={styles.channels}>
        {channels.map((channel) => (
          <li key={channel.id} className={styles.channel}>
            <span className={styles.channelLabel}>{channel.label}</span>
            {channel.href ? (
              <a
                href={channel.href}
                className={styles.channelValue}
                {...externalLinkProps(channel.href)}
              >
                {channel.value}
              </a>
            ) : (
              <span className={styles.channelValue}>{channel.value}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function splitChannels(channels: ContactChannel[]) {
  const reach: ContactChannel[] = [];
  const legal: ContactChannel[] = [];
  for (const channel of channels) {
    if (LEGAL_IDS.has(channel.id)) legal.push(channel);
    else reach.push(channel);
  }
  return { reach, legal };
}

function externalLinkProps(href: string) {
  if (!href.startsWith("http")) return {};
  return { target: "_blank", rel: "noopener noreferrer" } as const;
}
