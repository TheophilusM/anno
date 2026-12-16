# Anno

A year is a shape, not a to-do list.

Birthdays, trips, the fees that land in January, the project you keep meaning to
start. One place that holds what you have decided will happen, what it will cost,
and what it still needs from you. Your data lives in your own Google Drive, in a
folder you can open yourself.

## How it is put together

There is no backend. The whole app runs in the browser and talks to Google
directly, which is what makes the ownership claim true rather than a slogan:
no server of ours ever holds anyone's plans, because there is no server.

- Next.js 16 (App Router) on React 19, every route static
- Tailwind 4, theme in CSS, no config file
- Google Identity Services for sign in, Drive and Calendar REST for everything else
- A service worker and a manifest, so it installs to a home screen

The design follows the house system shared by the CBZ portals - navy `#1A2E5A`,
Geist, `PageBanner`, `KPICard`, the actions toolbar, `TabNavigation`,
`StatusPill` - so a screen here reads the same way as one from
`back_office_portal_fe`.

## Where a year lives

One folder in Drive called `Anno`, holding `anno-2027.json` and a file for every
other year. Plain JSON, two spaces, readable. Open it, copy it, back it up, take
it somewhere else; nothing is locked to this app.

The Drive permission is `drive.file`, which only ever shows an app the files it
created itself. The rest of a user's Drive is invisible to it.

Calendar gets its own calendar, named `Anno`, so plans show up beside normal
appointments without mixing into them. Hiding or deleting it touches nothing
else.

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
4. **Credentials** -> **Create credentials** -> **OAuth client ID** ->
   **Web application**
   - Authorised JavaScript origins: `http://localhost:3000` and your Vercel URL
   - No redirect URI is needed; the token client uses a popup
5. Copy the client ID into `.env.local`:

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

## What is not built yet

- **Gmail.** Read-only access that finds the booking confirmation, the quote and
  the receipt and files them against the item they belong to. It is the best
  idea in the whole app and it needs a Google verification review before anyone
  but the developer can turn it on, so it waits until the rest is in use.
- **The year in review.** What you planned against what happened: what slipped,
  what you spent against what you budgeted, what you quietly dropped in March.
  Most planners are amnesiac by design. This one does not have to be.
- **Push notifications.** The calendar does the nagging for now, which is better
  anyway, because that is where people already look.
