import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BodyBlocks } from "@/components/CupPage/BodyBlocks";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { getCupCompetition, getPublishedCupSlugs } from "@/lib/queries/cup";
import { getPublishedNotice, getPublishedNoticeParams } from "@/lib/queries/posts";
import { pageMetadata } from "@/lib/seo";
import { postDateLabel } from "@/lib/calendar";

interface Props {
  params: Promise<{ slug: string; post: string }>;
}

const PLACEHOLDER = "__nessun-avviso__";

export async function generateStaticParams() {
  const rows = await getPublishedNoticeParams();
  if (rows.length > 0) return rows;
  const [first] = await getPublishedCupSlugs();
  return [{ slug: first?.slug ?? PLACEHOLDER, post: PLACEHOLDER }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, post } = await params;
  const [competition, notice] = await Promise.all([
    getCupCompetition(slug),
    getPublishedNotice(slug, post),
  ]);
  if (!competition || !notice) return { title: "Avviso non trovato — Lega Calcio Studenti" };
  return pageMetadata({
    title: `${notice.title} — Bacheca ${competition.name}`,
    description: notice.dek || `Avviso della direzione della ${competition.name}.`,
    path: `/competizioni/${slug}/bacheca/${post}`,
  });
}

export default async function CupNoticePage({ params }: Props) {
  const { slug, post } = await params;
  const [competition, notice] = await Promise.all([
    getCupCompetition(slug),
    getPublishedNotice(slug, post),
  ]);
  if (!competition || !notice) notFound();

  return (
    <CupSubpage
      competition={competition}
      title={notice.title}
      facts={<p className={styles.eyebrow}>{postDateLabel(notice.dateLabel, notice.dateIso)}</p>}
      lead={notice.dek || undefined}
      current="bacheca"
    >
      <article className={styles.prose} aria-label={notice.title}>
        <BodyBlocks blocks={notice.body} />
      </article>
      <Link href={`/competizioni/${slug}/bacheca`} className={styles.textLink}>
        ← Tutta la bacheca
      </Link>
    </CupSubpage>
  );
}
