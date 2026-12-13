import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BodyBlocks } from "@/components/CupPage/BodyBlocks";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { bodyLength } from "@/lib/body-text";
import { postDateLabel } from "@/lib/calendar";
import { getCupCompetition, getPublishedCupSlugs } from "@/lib/queries/cup";
import { getPublishedNotices } from "@/lib/queries/posts";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string }>;
}

/** Oltre questa soglia l'avviso si apre nella sua pagina. */
const SHORT_NOTICE_CHARS = 420;

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const competition = await getCupCompetition(slug);
  if (!competition) return { title: "Bacheca — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Bacheca ${competition.name} — Lega Calcio Studenti`,
    description: `Rinvii, campi, orari e note della direzione della ${competition.name}.`,
    path: `/competizioni/${slug}/bacheca`,
  });
}

export default async function CupNoticesPage({ params }: Props) {
  const { slug } = await params;
  const competition = await getCupCompetition(slug);
  if (!competition) notFound();
  const notices = await getPublishedNotices(slug);

  return (
    <CupSubpage
      competition={competition}
      title="La"
      script="bacheca"
      lead="Rinvii, campi, orari, note della direzione."
      current="bacheca"
    >
      {notices.length === 0 ? (
        <CupAwaiting copy={CUP_AWAITING.notices} />
      ) : (
        <ol className={styles.noticeList}>
          {notices.map((notice, index) => {
            const href = `/competizioni/${slug}/bacheca/${notice.slug}`;
            const short = bodyLength(notice.body) <= SHORT_NOTICE_CHARS;
            const preview = notice.dek || notice.body.find((block) => block.type === "p")?.text;
            return (
              <li
                key={notice.slug}
                className={`${styles.notice} ${index === 0 ? styles.noticeLatest : ""}`}
              >
                <p className={styles.eyebrow}>{postDateLabel(notice.dateLabel, notice.dateIso)}</p>
                <h2 className={styles.noticeTitle}>
                  <Link href={href}>{notice.title}</Link>
                </h2>
                {short ? (
                  <div className={styles.prose}>
                    {notice.dek ? <p>{notice.dek}</p> : null}
                    <BodyBlocks blocks={notice.body} />
                  </div>
                ) : (
                  <>
                    {preview ? (
                      <div className={styles.prose}>
                        <p>{preview}</p>
                      </div>
                    ) : null}
                    <Link href={href} className={styles.textLink}>
                      Leggi l&apos;avviso
                    </Link>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </CupSubpage>
  );
}
