# The OAuth verification demo

What Google needs to see before they will let anyone outside the test list
grant Anno the Calendar scope, and the script to read while recording it.

Anno asks for one sensitive scope: `https://www.googleapis.com/auth/calendar`.
Everything else it uses is not sensitive. `drive.file` only ever sees files
Anno itself created, and openid, email and profile are ordinary sign-in.

The narrower `calendar.app.created` was checked and does not work here.
`Acl: insert` accepts only `calendar` or `calendar.acls`, and Anno's sharing
is an ACL rule on a calendar. So the broad scope is the honest one to ask for.

## Where the video goes

1. Upload at <https://studio.youtube.com> - Create, then Upload videos.
2. Set Visibility to **Unlisted**. Not Private: a reviewer who is not signed
   in as you cannot open a private video, and the submission is rejected.
3. Copy the watch link.
4. Paste it into the YouTube link field at
   <https://console.cloud.google.com/auth/verification?project=anno-518000>.
   If that page has moved, it is under APIs and Services, OAuth consent
   screen, in the same project.

## What has to be on camera

Google rejects videos for missing these, so none of them is optional.

- The app name and branding, matching what the consent screen says.
- The consent screen itself, in full, in English, not cut off.
- The client ID in the address bar while consent is being granted. Anno signs
  in through a popup, so the popup's own address bar has to be in frame. Do
  not crop it out.
- Each sensitive scope actually being used. For Anno that means the Calendar
  scope doing real work after it is granted, not just being asked for.

Record in English, with the system language in English. Screen only is fine -
no webcam. Narrate it, or add captions; narration is easier.

## Before you hit record

- Sign out of Anno completely, so the sign-in runs from the start.
- Use a clean browser window with no unrelated tabs.
- Have a second email address to hand for the sharing step.
- Make sure annoplanner.com is on the production build.
- Decide where the popup will appear and keep the window wide enough that its
  address bar is readable.

## The steps

Follow these in order. The order matters: Anno asks for the Calendar scope
only when a calendar feature is first used, so the consent screen will not
appear if you do the calendar part too early or too late.

1. Open <https://annoplanner.com>. Let the landing page sit for a moment so
   the name and logo are clearly on screen.
2. Press Sign in with Google. Let the popup open.
3. Pick the account. The first consent screen appears, asking for sign-in
   details and Drive. Hold here for three or four seconds so the whole screen
   and the address bar are readable, then allow it.
4. The year opens. Add a plan with a date, or open one that already exists.
5. Open that plan and choose to put it on your calendar. This is the moment
   the Calendar consent screen appears. Hold again, let it be read, allow it.
6. Switch to Google Calendar in another tab and show the event sitting in the
   Anno calendar. This is the proof the scope is used.
7. Back in Anno, go to Sharing. Add the second email address. Show that they
   now have access.
8. Open Settings, then Privacy and account, and show that access can be
   removed and the data deleted.

Steps 6 and 8 are the two most often left out, and the two reviewers most
want: what the scope is for, and how someone takes it back.

## The script

Read it as written. It runs about ninety seconds at a normal pace, which is
comfortably inside what reviewers expect. Pause where the steps say to hold -
silence over a consent screen is fine.

> This is Anno, a personal year planner at annoplanner.com. It helps one
> person plan their own year: trips, birthdays, bills and projects, with what
> each one costs.

> Anno has no server and no account of its own. Everything a person plans is
> kept in their own Google Drive and on their own calendar, so I am signing in
> with Google now.

*(step 3, consent screen on screen)*

> This first screen asks for sign-in details and for Drive. Anno uses the
> drive.file scope, so it only ever sees the one folder of plan files it
> creates itself. It cannot see anything else in the Drive.

> That is the planner. I will add a plan with a date on it.

*(step 5, calendar consent screen on screen)*

> Putting a plan on a calendar is the first time Anno needs Calendar access,
> so it asks here rather than at sign-in. Anno asks for the Calendar scope
> because it does two things an app needs full access for. It makes its own
> calendar, called Anno, and writes plans to it. And when someone shares a
> plan, it adds that person to the sharing permissions of that calendar. The
> narrower calendar scopes do not allow changing sharing permissions, which
> is why the full one is requested.

*(step 6, Google Calendar on screen)*

> Here is that plan in Google Calendar, in the separate Anno calendar. Anno
> writes to its own calendar, not to anyone's main one.

*(step 7, sharing)*

> Sharing works the same way. I am giving this address access, and Anno does
> that by adding them to that calendar's permissions. Nothing is copied to a
> server of mine, because there is not one.

*(step 8, privacy and account)*

> Access can be taken back at any time from here, and the plans can be
> deleted outright. Anno is open source, so anyone can check that this is all
> it does.

> That is the whole of what Anno uses the Calendar scope for.

## After it is submitted

Sensitive scope reviews are usually quoted at a few working days, though it
can run longer. Google replies by email and usually asks at least one
question. Answer it in the same thread rather than resubmitting.
