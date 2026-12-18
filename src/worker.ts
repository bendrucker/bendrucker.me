// The Worker entry, replacing the adapter's own default so a named entrypoint
// can sit alongside the Astro server. The Cloudflare Vite plugin re-exports
// everything this module exports, so `Publish` becomes callable over a service
// binding while HTTP still reaches only the default export's fetch.
import astro from "@astrojs/cloudflare/entrypoints/server";
import { routablePhotoRequest } from "./photos";
import { timed } from "./timing";

export { Publish } from "./publish";

export default {
  async fetch(request, env, context) {
    const { value, header } = await timed(async () =>
      astro.fetch(routablePhotoRequest(request), env, context),
    );
    const response = new Response(value.body, value);
    response.headers.set("Server-Timing", header());
    return response;
  },
} satisfies ExportedHandler<Env>;
