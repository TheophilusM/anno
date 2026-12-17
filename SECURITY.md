# Security

## Reporting something

Use GitHub's private vulnerability reporting on this repository: Security, then
Report a vulnerability. That opens a private thread rather than a public issue,
so nothing is on display while it is being fixed.

There is no bounty and no SLA. It is one person and a side project, so the
honest promise is that a report gets read and answered, not that it gets fixed
within a number of days.

## What Anno is, structurally

There is no backend. The browser talks to Google directly, holds a plan in the
user's own Drive, and nothing passes through a server belonging to this project
because there is no such server. That shapes everything below: there is no
database to breach, no logs holding anyone's plans, and no operator who could
read a year even if asked to.

It also removes the usual tools. There is no HttpOnly cookie, no server-side
session, and no place to put a secret, because anything the app knows, the
page knows, and anything the page knows is reachable by script running on the
page. Several of the decisions here are the best available answer given that,
rather than the textbook answer.

## Confidentiality

Plans live in the user's Drive under the `drive.file` scope, which only ever
shows an app the files that app created. Anno cannot see the rest of a Drive
and never asks to.

Integration secrets - today that means a Gemini API key - never go into the
plan file, because the plan file syncs, gets exported and gets copied. They
are sealed with AES-GCM 256 and kept on the device only. The key is either a
non-extractable `CryptoKey` in IndexedDB, which the browser will use but will
not hand back as bytes, or one derived from a passphrase with PBKDF2-HMAC-SHA256
at 600,000 iterations, which is OWASP's current figure. Argon2id would be a
better primitive and WebCrypto does not have it; reaching for it means shipping
WebAssembly, which means putting `eval` back into the policy to run it, and
that is a worse trade than a higher iteration count.

Deriving a key from the Google account id was considered and rejected. The
`sub` travels in the ID token and is not a secret, so deriving from it hands
the key to everyone holding the ciphertext. That is obfuscation using the word
encryption.

Access tokens are held in memory for the life of the page and are not written
to any storage. They used to sit in `sessionStorage`, which browsers write to
disk to restore tabs: a token good for somebody's Drive was landing in the
profile on disk, which is exactly what the encryption above exists to prevent.
The cost is that a reload has no token and asks Google for a fresh one
silently, which is the same path that already runs when one expires.

Sharing strips what the owner held back at the point the payload is built, not
in the reader's copy of the app. A figure marked private is absent from the
calendar event, so there is nothing to read back out of it.

## Integrity

This is the weakest of the three, and the place to look first.

Saves use optimistic concurrency against the Drive file's own revision, so two
devices editing one year cannot silently overwrite each other; the loser is
told and keeps its edits. The revision is read from the file rather than from a
folder listing, because listings are eventually consistent and a stale one
reads as a conflict that is not there.

Anything arriving from outside is validated against the same schema, whether it
was pasted in as JSON, read off a shared calendar, or produced by the
assistant. A shared plan in particular is written by another person: it used to
be parsed and cast, which meant a field of the wrong type went into the
reader's own year and from there into their Drive file. It is checked now.

The assistant can only call the same operations the app exposes to a person. It
cannot reach the plan directly, so it cannot do anything a user could not do
from the interface, and it cannot delete without being asked to.

What is not defended: a user's own Google account. If somebody else is signed
into it, they are the user as far as Anno is concerned, and no amount of client
code changes that.

## Availability

Anno depends on Google for storage and sign-in, and on Vercel for the static
files. If Google is down, a year cannot be loaded or saved; if Vercel is down,
the app does not load at all unless it has been installed, in which case the
service worker serves the shell from cache. That worker never caches a Google
API response, so a stale plan is never served as a current one.

This is a deliberate trade, not an oversight. Avoiding it means running a
server, and running a server means holding other people's plans, which is the
thing the whole design exists to avoid. An export to JSON is available at any
time and is the answer to being locked out of either service.

## The limit worth stating plainly

None of this protects against script executing on the origin. If an attacker
can run code in the page, they can ask the app to decrypt, exactly as the app
does, and no cipher choice changes that. The defences that matter there are the
Content Security Policy, keeping third-party script out, and `connect-src`,
which allowlists four Google hosts so that code which somehow does run has
nowhere to send what it reads.

`script-src` carries `unsafe-inline`, which is a known weakness rather than an
oversight. Removing it needs per-request nonces, which needs middleware, which
makes every route dynamic and gives up static rendering for the whole app. The
trade taken is to stay a static client and spend the budget on `connect-src`,
`object-src` and `frame-ancestors` instead. `unsafe-eval` is not shipped; it is
switched on for the dev server only.

Google's sign-in script carries no integrity hash. It cannot usefully carry one:
Google serves it unversioned and rolls it forward without notice, so a pinned
hash would break sign-in on their next deploy rather than catch anything. The
allowlist entry is the control that is actually available.
