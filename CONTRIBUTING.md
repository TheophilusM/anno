# Contributing

Anno is small on purpose. The thing that makes it worth using is that your year
lives in your own Drive and nowhere else, so the bar for a change is: does it
stay true after this?

## Running it

```
npm install
npm run dev
```

You need a Google OAuth client ID of your own in `.env.local` to sign in. See
the README. Without one, the demo mode on the sign-in screen works offline and
is enough for most front-end work.

## Before a pull request

```
npm run lint
npm run typecheck
npm test
npm run build
```

All four checks must pass. Oxlint checks TypeScript, Next.js and React hooks. The React Compiler checks for render purity, refs and state updates in effects are outside this check.

## What will not be merged

- A backend, a database, or anything that puts a copy of somebody's plan on a
  server we run. There is no analytics and no telemetry, and that is the point.
- A Google scope wider than it needs. `drive.file` only ever shows the app the
  files it made itself, and that limitation is a feature.
- A paid tier, an account system, or a sign-in that is not the user's own
  Google account.

## Style

ASCII punctuation. Comments explain why something is the way it is, not what
the line does. Match the file you are in.
