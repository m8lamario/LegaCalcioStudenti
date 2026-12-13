import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { Panel } from "@/components/CupPage/Panel";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { getCupInfo, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupInfo(slug);
  if (!data) return { title: "Info — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Info ${data.competition.name} — Lega Calcio Studenti`,
    description: `Campi e contatti della ${data.competition.name}.`,
    path: `/competizioni/${slug}/info`,
  });
}

const SOCIAL_LABELS: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export default async function CupInfoPage({ params }: Props) {
  const { slug } = await params;
  const data = await getCupInfo(slug);
  if (!data) notFound();

  const social = Object.entries(data.social).filter(([, href]) => Boolean(href));
  const contacts = data.contacts ?? {};
  const hasDirect = Boolean(contacts.email || contacts.phone || contacts.address || contacts.notes);
  const hasContacts = hasDirect || social.length > 0;
  const hasVenues = data.venues.length > 0;

  return (
    <CupSubpage
      competition={data.competition}
      title="Dove e"
      script="chi"
      lead="I campi delle partite e i recapiti della coppa."
      current="info"
    >
      {hasVenues || hasContacts ? (
        <div className={styles.infoGrid}>
          {hasVenues ? (
            <Panel accent="blue" category="Dove" title="Campi" headingId="campi">
              <ul className={styles.venueList}>
                {data.venues.map((venue) => {
                  const content = (
                    <>
                      <span className={styles.venueName}>{venue.name}</span>
                      {venue.address ? (
                        <span className={styles.venueAddress}>{venue.address}</span>
                      ) : null}
                    </>
                  );
                  return (
                    <li key={venue.id}>
                      {venue.mapsUrl ? (
                        <a
                          className={styles.venueRow}
                          href={venue.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {content}
                          <span className={styles.textLink}>Apri la mappa</span>
                        </a>
                      ) : (
                        <div className={styles.venueRow}>{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}
          {hasContacts ? (
            <Panel category="Chi" title="Contatti" headingId="contatti">
              {hasDirect ? (
              <ul className={styles.contactList}>
                {contacts.email ? (
                  <li>
                    <a className={styles.contactLink} href={`mailto:${contacts.email}`}>
                      {contacts.email}
                    </a>
                  </li>
                ) : null}
                {contacts.phone ? (
                  <li>
                    <a className={styles.contactLink} href={`tel:${contacts.phone.replaceAll(/\s/g, "")}`}>
                      {contacts.phone}
                    </a>
                  </li>
                ) : null}
                {contacts.address ? (
                  <li>
                    <span className={styles.contactText}>{contacts.address}</span>
                  </li>
                ) : null}
                {contacts.notes ? (
                  <li>
                    <p className={styles.note}>{contacts.notes}</p>
                  </li>
                ) : null}
              </ul>
              ) : null}
              {social.length > 0 ? (
                <ul
                  className={hasDirect ? styles.socialList : styles.contactList}
                  aria-label="Social"
                >
                  {social.map(([network, href]) => (
                    <li key={network}>
                      <a
                        className={styles.socialLink}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {SOCIAL_LABELS[network] ?? network}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          ) : null}
        </div>
      ) : (
        <CupAwaiting copy={CUP_AWAITING.info} />
      )}
    </CupSubpage>
  );
}
