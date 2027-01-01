# Cloudflare's own timings on every www response, for the delivery panel that
# `?debug` opens. RUM would add a Server-Timing header by itself, but it also
# injects its beacon script into every page. This rule adds the same numbers
# from the ruleset engine's timing fields and nothing else.
#
# `add` rather than `set`, so a Worker's own Server-Timing survives beside it.
# The names carry a `cf-` prefix so they can't collide with the metrics RUM
# would add if it were ever turned on.
locals {
  server_timing = join("", [
    "concat(",
    "\"cf-edge;dur=\", to_string(cf.timings.edge_msec), ",
    "\", cf-origin;dur=\", to_string(cf.timings.origin_ttfb_msec), ",
    "\", cf-worker;dur=\", to_string(cf.timings.worker_msec)",
    ")",
  ])
}

resource "cloudflare_ruleset" "response_headers" {
  zone_id     = var.cloudflare_zone_id
  name        = "default"
  description = ""
  kind        = "zone"
  phase       = "http_response_headers_transform"

  rules = [
    {
      ref         = "server_timing"
      description = "Add Cloudflare edge, origin and Worker timings as Server-Timing"
      expression  = "(http.host eq \"www.${var.domain}\")"
      action      = "rewrite"
      action_parameters = {
        headers = {
          "server-timing" = {
            operation  = "add"
            expression = local.server_timing
          }
        }
      }
    },
  ]
}
