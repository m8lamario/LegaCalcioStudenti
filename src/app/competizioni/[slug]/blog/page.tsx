import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { CUP_AWAITING, hasPublicCupResults } from "@/data/cupAwaiting";
import { getCupBlogHref } from "@/data/cupBlog";
import { getCupCompetition, getPublishedCupSlugs } from "@/lib/queries/cup";
import { getPublishedPostsByCompetition } from "@/lib/queries/posts";
import { pageMetadata } from "@/lib/seo";
import styles from "@/components/CupBlog/CupBlog.module.css";

interface BlogIndexProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({
  params,
}: BlogIndexProps): Promise<Metadata> {
  const { slug } = await params;
  const competition = await getCupCompetition(slug);

  if (!competition) {
    return { title: "Cronache non trovate — Lega Calcio Studenti" };
  }

  return pageMetadata({
    title: `Cronache ${competition.name} — Lega Calcio Studenti`,
    description: `Le cronache della ${competition.name}${competition.city ? ` a ${competition.city}` : ""}.`,
    path: getCupBlogHref(slug),
  });
}

export default async function CupBlogIndexPage({ params }: BlogIndexProps) {
  const { slug } = await params;
  const competition = await getCupCompetition(slug);
  if (!competition) {
    notFound();
  }
  const posts = hasPublicCupResults(slug)
    ? await getPublishedPostsByCompetition(slug)
    : [];

  return (
    <CupSubpage
      competition={competition}
      title="Le"
      script="cronache"
      lead={`I racconti di campo della ${competition.name}${competition.city ? ` a ${competition.city}` : ""}.`}
      current="cronache"
    >
      {posts.length === 0 ? (
        <CupAwaiting copy={CUP_AWAITING.news} />
      ) : (
        <div className={styles.grid}>
          {posts.map((post) => (
            <Link
              key={post.slug}
              href={getCupBlogHref(slug, post.slug)}
              className={styles.card}
            >
              <div className={styles.cardMedia}>
                <Image
                  src={post.image}
                  alt={post.imageAlt}
                  fill
                  sizes="(max-width: 960px) 100vw, 46vw"
                  className={styles.cardImage}
                />
              </div>
              <div className={styles.cardBody}>
                <span className={styles.meta}>
                  {post.authors.join(", ")} · {post.dateLabel}
                </span>
                <h2 className={styles.cardTitle}>{post.title}</h2>
                <p className={styles.excerpt}>{post.dek}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </CupSubpage>
  );
}
