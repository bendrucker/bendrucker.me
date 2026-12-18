# Applied by .github/workflows/terraform.yml on merge to main, under a role
# bendrucker/infrastructure creates. The state is readable locally under the
# Administrator SSO profile.
terraform {
  backend "s3" {
    bucket       = "ben-drucker-terraform-state"
    key          = "bendrucker-me/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
  }

  required_version = ">= 1.11"
}
