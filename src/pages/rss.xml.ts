export const prerender = true;

import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { getPath } from "@/blog/path";
import { getSortedPosts } from "@/blog/posts";
import { postSummary } from "@/blog/summary";
import { SITE } from "@/config";

export async function GET() {
  const posts = await getCollection("blog");
  const sortedPosts = getSortedPosts(posts);
  return rss({
    title: SITE.title,
    description: SITE.desc,
    site: SITE.website,
    items: sortedPosts.map((post) => ({
      link: getPath(post.id),
      title: post.data.title,
      description: postSummary(post),
      pubDate: new Date(post.data.modDatetime ?? post.data.pubDatetime),
    })),
  });
}
