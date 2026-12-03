import type { CollectionEntry } from "astro:content";
import { SITE } from "@/config";

export const postFilter = ({ data }: CollectionEntry<"blog">): boolean => {
  const isPublishTimePassed =
    Date.now() >
    new Date(data.pubDatetime).getTime() - SITE.scheduledPostMargin;
  return !data.draft && (import.meta.env.DEV || isPublishTimePassed);
};

export const getSortedPosts = (
  posts: CollectionEntry<"blog">[],
): CollectionEntry<"blog">[] =>
  posts
    .filter((post) => postFilter(post))
    .toSorted(
      (a, b) =>
        Math.floor(
          new Date(b.data.modDatetime ?? b.data.pubDatetime).getTime() / 1000,
        ) -
        Math.floor(
          new Date(a.data.modDatetime ?? a.data.pubDatetime).getTime() / 1000,
        ),
    );
