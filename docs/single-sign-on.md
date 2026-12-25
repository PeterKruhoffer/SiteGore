# Sign in through Google, Microsoft and others

[Back to README](../README.md)

Members can sign in through an OpenID Connect provider, such as Google Workspace, Microsoft Entra or Keycloak. The sign-in page gets a button for it, and passwords keep working. SiteGore has been tried with Keycloak only, not with Google or Microsoft themselves.

## Turn it on

1. At the provider, register SiteGore as a confidential web app with `https://<your CMS>/admin/sign-in/oidc/callback` as its redirect address, exactly.
2. Give the CMS [these settings](settings.md) and restart it:

   | Variable | What it is |
   | --- | --- |
   | `SITEGORE_OIDC_ISSUER` | The provider's issuer, an `https://` address. Google: `https://accounts.google.com`. Entra: `https://login.microsoftonline.com/<tenant id>/v2.0`. Keycloak: `https://<host>/realms/<realm>`. |
   | `SITEGORE_OIDC_CLIENT_ID`, `SITEGORE_OIDC_CLIENT_SECRET` | The app you register at the provider, a confidential web app. |
   | `SITEGORE_OIDC_LABEL` | The button says "Sign in with" this, such as `Google`. |

3. Give each member the email address they have at the provider, on their page under **Members**. Only members can sign in this way.

**The provider needs TLS 1.3**, because Blood's TLS speaks no older version.

## How an account belongs to a member

The first time someone signs in, the provider's account is linked to the member with that address, but only when the provider says it has verified the address (`email_verified`, or `xms_edov` from Entra, which you add as an optional claim). After that the account signs in as that member whatever its address becomes, and no other account can link to the member. Giving the member a new address unlinks the account.

## What the CMS checks

It asks for `openid email profile`. The sign-in uses the authorization code flow with PKCE, `state` and `nonce`. The state is also kept in a cookie, so a sign-in started in one browser cannot be finished in another, and each one can be finished once, within ten minutes. The ID token comes straight from the provider over TLS, and the CMS still checks its RS256 or ES256 signature against the provider's published keys, its issuer, audience, expiry and nonce. The CMS reads the provider's settings and keys at each sign-in, so a provider that changes its keys needs no restart. A sign-in waits for the provider on the threads that store files, not on the thread that answers other requests.
