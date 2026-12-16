# The token arrives as CLOUDFLARE_API_TOKEN, read from Secrets Manager by
# the workflow, scoped to this zone alone.
provider "cloudflare" {}
