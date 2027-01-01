import type { APIRoute } from "astro";
import { edgeReport } from "@/delivery/edge";

export const prerender = false;

/**
 * The visitor's own connection as the Worker sees it. Every response describes
 * one reader, so it must stay uncached, and the panel fetches it from the
 * client to keep it out of the cached page.
 */
export const GET: APIRoute = ({ request, cache }) => {
  cache.set(false);
  const body = JSON.stringify(
    edgeReport(Reflect.get(request, "cf"), request.headers),
  );

  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
};
