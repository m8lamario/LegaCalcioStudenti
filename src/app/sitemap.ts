import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { getCupBlogHref } from "@/data/cupBlog";
import { cacheTags } from "@/lib/cache-tags";
import { getPublishedPosts } from "@/lib/queries/posts";
import { getSitemapCupPaths } from "@/lib/queries/cup";
import { absoluteUrl } from "@/lib/seo";

async function getSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("max");
  cacheTag(cacheTags.competitions, cacheTags.posts);

  const [cupPaths, posts] = await Promise.all([
    getSitemapCupPaths(),
    getPublishedPosts(),
  ]);

  const staticPaths = [
    "/",
    "/contatti",
    "/collabora",
    "/finali-nazionali",
    "/privacy",
    "/terms",
    "/cookie",
  ];

  const articlePaths = posts.map((post) =>
    getCupBlogHref(post.competitionSlug, post.slug),
  );

  return [...staticPaths, ...cupPaths, ...articlePaths].map((path) => ({
    url: absoluteUrl(path),
    lastModified: new Date(),
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return getSitemapEntries();
}
