import type { APIRoute } from "astro";
import { edgeReport } from "@/delivery/edge";

export const prerender = false;

/**
 * The visitor's own connection as the Worker sees it, for the delivery panel.
 * Every response describes one reader, so nothing may cache it: not the edge,
 * not the browser, and not the page, which is why the panel fetches this
 * rather than the page rendering it.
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
