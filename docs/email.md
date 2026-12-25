# Email about reviews

[Back to README](../README.md)

With a mail server, SiteGore emails administrators and reviewers when something is sent for review, and emails the editor when it is approved or sent back. Without one, everybody still sees the same under **Reviews**.

## Turn it on

1. Put your mail provider's server and sign-in in `.env`, or wherever [the CMS's settings](settings.md) are:

   ```sh
   SITEGORE_SMTP_HOST=smtp.example.com
   SITEGORE_SMTP_USER=cms@example.com
   SITEGORE_SMTP_PASSWORD=the-password
   SITEGORE_MAIL_FROM="SiteGore <cms@example.com>"
   ```

   Your provider must allow that sender. The links in the email lead to `SITEGORE_PUBLIC_URL`, which Compose takes from `SITEGORE_CMS_URL`.
2. Restart the CMS, with `docker compose up -d` in Compose.
3. Give the members an email address on their page under **Members**, yourself first.
4. Press **Send me a test email** under **Connected site**. Reload the page after a few seconds to see whether it was sent, and if not, why.

Members can turn the email off under their own account.

## Settings you may need

| Variable | What it is |
| --- | --- |
| `SITEGORE_SMTP_PORT` | 587 when unset. 465 uses TLS from the first byte, and every other port uses STARTTLS. |
| `SITEGORE_SMTP_TLS` | `off` sends without encryption, only for a server on the same machine or private network. It cannot be combined with a password. |

## Check these first

**The mail server needs TLS 1.3**, a certificate from a public authority, and an IPv4 address. Blood's TLS speaks no older version, and nobody outside the Blood project has audited it. In December 2026, Gmail, Office 365, SendGrid, Mailgun, Amazon SES, Resend, Brevo and Fastmail accepted the connection on port 587. Postmark did not, because it offered no TLS 1.3.

**Railway allows email only on its Pro plan and above.** On other plans every message waits and then gives up. Everything else works. Deploy again after changing the plan.

## When sending fails

A slow or broken mail server holds up nothing else. When the server does not answer or asks to wait, SiteGore tries the message again for a day, after 1 minute at first and then at most an hour apart. When the server refuses the address or the message for good, it stops. If the CMS stops in the moment between sending a message and noting it, that message is sent twice.

The password is not stored in the database.
