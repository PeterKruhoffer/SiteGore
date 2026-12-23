import { defineRailway, postgres, project, service } from "railway/iac";

// Deploy with `railway up --service sitegore` and `railway up --service site`; both build the
// root Dockerfile from this checkout. docs/deployment.md has the steps.
//
// SiteGore's Blood libraries dial IPv4 only. Railway's private domains resolve to IPv4 in
// environments created after 2025-10-16 and to IPv6 only in older ones, so this project needs a
// newer environment.
export default defineRailway((ctx) => {
  // Railway's postgres-ssl:18, the major version compose.yaml and CI run.
  const db = postgres("Postgres");

  const cms = service("sitegore", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/health",
    healthcheckTimeout: 120,
    env: {
      PORT: "8080",
      // The private address, over Railway's WireGuard network. Railway's Postgres serves a
      // certificate from its own CA, which pkg/pg cannot verify, and pkg/pg's default sslmode,
      // prefer, then fails instead of falling back. So TLS stays off on this hop.
      DATABASE_URL: "${{Postgres.DATABASE_URL}}?sslmode=disable",
      // Generated on the first apply and kept after that. Read them in the service's variables.
      SITEGORE_ADMIN_PASSWORD: { generator: "${{secret(24)}}" },
      SITEGORE_API_KEY: { generator: "${{secret(48)}}" },
      SITEGORE_PREVIEW_URL: "https://${{site.RAILWAY_PUBLIC_DOMAIN}}/preview",
      SITEGORE_DEMO: "true",
    },
  });

  const site = service("site", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    // The image starts the CMS unless told otherwise.
    start: "site",
    healthcheck: "/health",
    healthcheckTimeout: 120,
    env: {
      PORT: "8080",
      // Content over the private network; media links in pages use the public address.
      SITEGORE_URL: "http://${{sitegore.RAILWAY_PRIVATE_DOMAIN}}:8080",
      SITEGORE_PUBLIC_URL: "https://${{sitegore.RAILWAY_PUBLIC_DOMAIN}}",
      SITEGORE_API_KEY: cms.env.SITEGORE_API_KEY,
      // For canonical links.
      SITE_URL: "https://${{RAILWAY_PUBLIC_DOMAIN}}",
    },
  });

  return project(ctx.projectName ?? "SiteGore", { resources: [db, cms, site] });
});
