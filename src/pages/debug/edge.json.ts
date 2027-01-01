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
  const started = performance.now();
  cache.set(false);
  const body = JSON.stringify(
    edgeReport(Reflect.get(request, "cf"), request.headers),
  );

  // Workers freeze the clock between I/O, so this reads zero in production
  // unless the handler awaited something. It's here so the panel can tell an
  // `app` metric Cloudflare passed through from one it dropped.
  const handler = performance.now() - started;

  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Server-Timing": `app;dur=${handler.toFixed(1)}`,
      "X-Robots-Tag": "noindex",
    },
  });
};
