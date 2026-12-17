# Anno

**A year is a shape, not a to-do list.**

[**Open Anno**](https://annoplanner.com) &middot; [Questions, answered](https://annoplanner.com/faq) &middot; MIT

Birthdays, trips, the fees that land in January, the project you keep meaning to
start. One place that holds what you have decided will happen, what it will
cost, and what it still needs from you.

Your year lives in your own Google Drive, as a JSON file you can open. There is
no account to create, no subscription, and no server of mine that ever sees it.

![The year grid, with the months down the page and January's plans beside them](docs/the-year.jpg)

The sample year above is the one behind "Explore a sample year" on the site, so
you can click through it without signing in to anything.

## Why "Anno"

Latin for "in the year". Not an abbreviation and not an invented word: it is the
one sitting inside *anno domini*, *annual*, *anniversary* and *annals*.

The grammar is why it fits. *Annus* is a year; *anno* is the form that means
**in** it - a year you are inside rather than one you are looking at from the
outside. That is the whole idea of the app in a single word, and it reads the
same way in most languages, which mattered because this was never meant to be an
app for one country.

## What makes it different

Most planners are someone else's database with your life in it. This one is not
a database at all.

There is no backend. The whole app runs in your browser and talks to Google
directly. That is what makes the ownership claim structural rather than a
promise on a marketing page: no server of mine holds anyone's plans, because
there is no server. If this project were abandoned tomorrow, your year would
still be a readable file in a folder you control.

The code is public for the same reason. Every claim on the
[questions page](https://annoplanner.com/faq) about where your data goes
is a claim about code you can read.

## How it is put together

- Next.js 16 (App Router) on React 19, every route static
- Tailwind 4, theme in CSS, no config file
- Google Identity Services for sign in, Drive and Calendar REST for the rest
- A service worker and a manifest, so it installs to a home screen
- `node --test` over the planning, storage and Google logic

## Where a year lives

One folder in Drive called `Anno`, holding `anno-2027.json` and a file for every
other year. Plain JSON, two spaces, readable. Open it, copy it, back it up, take
it somewhere else; nothing is locked to this app.

The Drive permission is `drive.file`, which only ever shows an app the files it
created itself. The rest of a user's Drive is invisible to it.

Calendar gets its own calendar, named `Anno`, so plans show up beside normal
appointments without mixing into them. Hiding or deleting it touches nothing
else.

## What it does

**The year.** Birthdays, trips, projects, bills and milestones as one object
type, each with a date or a window, a budget, people, a checklist and notes.

**Google Calendar, both ways.** Push the year out to a calendar Anno owns, so
plans sit beside normal appointments on every device. Pull events the other way
and bring what is already in your calendar in as items. A pull cannot duplicate:
anything already carrying its event id is skipped, and so is anything with the
same title on the same day, which catches the item you typed by hand.

**Categories and size.** Kind says what a thing is about; category says what
sort of commitment it is - event, appointment, task, project, goal - which is
the question you actually ask when deciding what to do this week. Size is minor,
normal or major, and only the ends of that show on a row.

**Appointments.** An item with a clock time becomes a timed calendar event
rather than an all-day one, which is the only kind a phone alerts you about
minutes beforehand.

**Budgets.** One for the whole year, or one for a month. Lines you type
yourself, and lines pulled from the year that report the item's own figures and
stay right when you update the item. Income on the other tab, so a month tells
you whether it works.

**Sharing.** Grant someone access once - a Google address, one ACL rule they
can revoke themselves - then tick item by item what they see. It runs over a
calendar rather than the Drive file, because `drive.file` only shows an app the
files it created, so a plan file their browser did not create is invisible to
their copy of Anno. Read-only on purpose: two people editing with no server to
arbitrate loses somebody's work. They can copy an item into their own year.

**Reminders.** The reminder on an item travels into Google Calendar and Google
alerts the phone. Anno also raises its own notification for today while it is
open. There is no push when it is closed - that needs a server holding a
subscription, and not having one is the point.

**Installs as an app.** From inside the app, not from a browser menu, with the
offer staying on the Storage page after it has been dismissed.

**Recurring things.** A birthday or a renewal carries into every later year.
There is no server to run a job on New Year's Eve, so the same work happens
when a year is opened: read the years that exist, find what repeats, write in
what is missing. Real copies rather than projections, with nothing ticked and
no calendar event carried over, because last year's rent being paid says
nothing about this year's. Forwards only.

**A JSON console.** Take one item out as JSON, hand it to a model with the
schema that travels with it, paste what comes back. Nothing is applied until the
paste has been read and what it would do is on screen.

**An assistant.** Say "my sister's wedding is on the fourteenth of June in
Bulawayo" and it is in the year. Gemini, on your own API key and your own free
quota, calling tools the app executes - the model never touches the plan
directly. Dictation through the Web Speech API, so it works with a phone in a
cradle.

## Light and dark

Two themes off one set of names. Dark is a grey-blue rather than black, light is
a cool paper rather than flat white, and `color-scheme` sits on the root so
Chrome does not force-darken the light theme on a machine set to dark.

## Security, and what it is not

Worth being exact, because the easy claims here are the false ones.

**The plan file in Drive is plaintext, on purpose.** It is already behind your
Google account, and encrypting it would destroy the thing that makes the app
yours - that you can open the file and read it. A key derived from your Google
user id would be worse than nothing: the id is a public identifier that travels
in every ID token, so anyone holding the ciphertext could derive the key. That
is obfuscation wearing the word encryption, and it is not built here.

**Integration keys never go to Drive at all.** A Gemini key in the plan file
would ride along with every sync, backup and copy you ever take of your own
data. Keys stay on the device, sealed with AES-GCM under a non-extractable
WebCrypto key held in IndexedDB - the browser will use it and will not hand over
its bytes, so lifting the profile off disk yields ciphertext and nothing to open
it with. Optionally the seal is a PBKDF2-SHA256 key at 310,000 rounds derived
from a passphrase, which is the only genuinely user-specific secret available to
an app with no server.

**What none of this stops is script running on the origin.** Nothing in a
browser does; an attacker executing in the page can ask the app to decrypt,
exactly as the app does. The defence against that is the CSP in `next.config.ts`
and keeping third-party script out. `connect-src` is the line that earns its
keep: four Google hosts and nothing else, so injected script has nowhere to send
what it reads.

One known weakness, stated rather than hidden: `script-src` carries
`unsafe-inline`. Removing it needs per-request nonces, which needs middleware,
which makes every route dynamic and gives up static rendering for the whole app.
The trade taken was to stay static and spend the budget on `connect-src`.

## Running it

```
npm install
npm run dev
```

It opens at http://localhost:3000. Without an OAuth client the Google button is
switched off and the demo still works, so you can develop the whole UI before
touching Google Cloud.

## Switching Google on

1. Google Cloud Console, new project, **APIs and Services**
2. Enable the **Google Drive API** and the **Google Calendar API**
3. **OAuth consent screen**: External, add your own account as a test user.
   While the app is in testing only listed accounts can sign in, which is
   exactly what you want until it is worth publishing
4. The Calendar scope is the broad one, because Google offers no narrow
   alternative. Anno confines itself to the calendar it created and never
   writes to your primary, but the consent screen will say more than that
5. **Credentials** -> **Create credentials** -> **OAuth client ID** ->
   **Web application**
   - Authorised JavaScript origins: `http://localhost:3000` and your Vercel URL
   - No redirect URI is needed; the token client uses a popup
6. Copy the client ID into `.env.local`:

```
NEXT_PUBLIC_GOOGLE_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
```

The client ID is public by design - it is in the page source of every app that
uses this flow. It is not a secret, and there is no client secret anywhere in
this project because there is nothing to keep one in.

## Deploying

Vercel, connected to the GitHub repo. Add `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to the
project's environment variables for Production and Preview, then add the
deployment URL to the authorised origins in Google Cloud. Preview deployments
get a new URL each time, so sign in only works on previews whose URL you have
added - test Google on production or on a stable preview alias.

Gemini needs no setup here. Each person connects their own key on the Storage
page, from https://aistudio.google.com/apikey, and it is sealed on their device.

## What is not built yet

- **Gmail.** Read-only access that finds the booking confirmation, the quote and
  the receipt and files them against the item they belong to. It is the best
  idea in the whole app and it needs a Google verification review before anyone
  but the developer can turn it on, so it waits until the rest is in use.
- **Push notifications.** The calendar does the nagging for now, which is better
  anyway, because that is where people already look.

## Google setup

You need your own OAuth client. It takes about five minutes.

1. console.cloud.google.com, create a project (call it Anno).
2. APIs and Services > Library: enable **Google Drive API** and **Google
   Calendar API**.
3. APIs and Services > OAuth consent screen: External. App name Anno, your
   email as support and developer contact. Add the homepage and the link to
   the FAQ as the privacy policy.
4. Scopes: add `drive.file`, `openid`, `email`, `profile`. Do **not** add the
   calendar scope here - see below.
5. Credentials > Create credentials > OAuth client ID > Web application.
   Authorised JavaScript origins: `http://localhost:3000` and your deployed
   URL. Leave redirect URIs empty; the token client uses a popup.
6. Put the client ID in `.env.local` as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and in
   the same variable on your host.

### Why the calendar scope is not in step 4

`drive.file` is non-sensitive, because it only ever exposes files the app
created itself. An app asking for only the step 4 scopes can be published
straight away and anyone can sign in with no warning screen.

The calendar scope is sensitive. An unverified app asking for it shows every
user an "unverified app" interstitial, and asking for it at sign-in would put
that screen in front of the whole app, including the parts that have nothing to
do with calendars.

So Anno asks for it separately, the first time somebody uses a calendar
feature. Everyone can sign in and plan a year on day one. The calendar half -
pulling events in, pushing plans out, sharing - lights up for whoever grants
it, and while the app is unverified that means you and the test users you add
on the consent screen, up to a hundred of them.

If you want calendar access to work for the public, submit the app for
verification: it needs a privacy policy at a domain you own and verify, a
homepage, and a video walking through the consent flow. Expect weeks, not days.

## Open source

MIT. Fork it, run your own copy, point it at your own Google client ID - there
is no server of mine in the path, so a fork is a complete product rather than a
client for something I host.

If you want to run it for yourself rather than use the hosted one, that is the
expected case, not a workaround. The hosted copy at
https://annoplanner.com exists so that someone can try it without
installing anything; it holds no data of yours either way.

See CONTRIBUTING.md for what will and will not be merged.

## Buying me a coffee

Off by default. Set NEXT_PUBLIC_SUPPORT_URL to a Ko-fi or Buy Me a Coffee link
and the FAQ grows one answer pointing at it. Leave it unset and the app never
mentions money anywhere - which is the right default for a build somebody
forked, since a dead tip jar pointing at me is worse than no tip jar.

It is a tip jar and not a price. Nothing sits behind it, there is no supporter
tier, and the app never knows whether anyone clicked. It goes towards the
domain, about twelve dollars a year; hosting is free at this size and the
storage is the user's own Drive, so that is the whole running cost.
