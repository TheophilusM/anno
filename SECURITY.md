# Security

## Reporting something

Use GitHub's private advisory form:
https://github.com/TheophilusM/anno/security/advisories/new

That keeps it between us until there is a fix. Please do not open a public
issue for a vulnerability.

I am one person doing this outside work hours. Expect an acknowledgement within
a week. If a report is genuinely serious I will prioritise it over everything
else in the project, but I cannot promise a commercial response time and would
rather say so than pretend.

## Supported versions

Whatever is on `main` and deployed. There are no release branches and no
backports - the app is a static site that everybody loads fresh, so there is
only ever one version in use.

## What the threat model actually is

Worth stating plainly, because it is unusual and it rules a lot in and out.

Anno has no backend, no database and no server-side code. There is no account
system, no session store, and nothing of any user's is held anywhere I control.
So the whole category of server-side vulnerability - injection into my database,
broken access control between tenants, a leaked dump - does not exist here,
because the thing that would be attacked does not exist.

What is left, and what I do care about:

- **Anything that exfiltrates a user's data to a third party.** The app holds a
  live Google access token and a Gemini API key in the browser. A dependency or
  a code path that ships either somewhere is the worst thing that could happen
  to this project.
- **XSS.** It is the delivery mechanism for the above. The Content Security
  Policy in `next.config.ts` is the main defence and it is deliberately tight on
  `connect-src`: four Google hosts and nothing else, so even injected code has
  nowhere to send what it steals.
- **Scope creep in the OAuth request.** Asking for more Google access than a
  feature needs is a security bug here, not a product decision.
- **A supply chain attack through npm.** Dependencies are few on purpose.

## Known weaknesses, stated rather than hidden

- **`script-src` allows `'unsafe-inline'`.** Next.js inlines bootstrap script,
  and the theme has to be applied before first paint to avoid a white flash.
  Removing it means nonces, which means a server to generate them, which means
  giving up the property this whole project exists for. The trade is deliberate
  and I would rather you knew about it than found it.
- **The plan file in Drive is not encrypted.** The reasoning is in the README and
  in the FAQ. Short version: every place a key could live is worse than the
  problem it solves, and Google's own encryption at rest already applies.
- **Secrets are per-device.** The Gemini key is sealed with a non-extractable
  WebCrypto key in IndexedDB. Someone with an unlocked, signed-in device can use
  the app as you. That is true of your browser generally.

## Out of scope

Reports that amount to "the Google client ID is visible in the bundle". It is
public by design; there is no client secret in a browser OAuth flow.
