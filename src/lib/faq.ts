/*
 * Module: faq
 * Purpose: the questions somebody sensibly asks before trusting an app with
 *          their year, and honest answers to them.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Content, not components, so the page can group and search it and so an
 * answer can be corrected without touching layout. Every answer here has to
 * stay true of the code. If a change makes one of these wrong, the answer
 * changes in the same commit.
 */

export type Answer = { q: string; a: string[] };
export type Section = { id: string; title: string; blurb: string; items: Answer[] };

export const FAQ: Section[] = [
  {
    id: "data",
    title: "Your data",
    blurb: "The part that matters. Read this one if you read nothing else.",
    items: [
      {
        q: "Where is my plan actually stored?",
        a: [
          "In your own Google Drive, in a folder called Anno, as one plain JSON file per year - anno-2027.json and so on.",
          "Not a copy in your Drive. The only one. There is no database behind this app, so there is nowhere else it could be.",
          "You can open the folder in Drive right now and read the file. It is not encoded or obfuscated. If Anno disappeared tomorrow your year would still be sitting there in a format any text editor can open.",
        ],
      },
      {
        q: "Do you have a server that sees my plan?",
        a: [
          "No, and this is structural rather than a promise. Anno is a static site - HTML, CSS and JavaScript on a CDN. There is no backend, no API of mine, no database.",
          "Your browser talks to Google directly. The request for your file goes from your machine to googleapis.com and the answer comes back to your machine. Nothing of mine is in the middle, because there is no middle.",
          "That is also why there is no account to create and no password to forget. There is nothing of yours for me to hold.",
        ],
      },
      {
        q: "Is my data encrypted?",
        a: [
          "The file in your Drive is not encrypted, and I want to be straight about why rather than claim something that sounds better.",
          "Encrypting it would mean a key, and a key has to live somewhere. Derived from something public like your Google account id, it protects nobody - anyone holding the file could derive it too. Held on your device, you lose the whole year the day you lose the phone. Held by me, I am now a company with your keys, which is the thing this app exists to avoid.",
          "What that file has instead is Google's own encryption at rest, Google's access controls, and the fact that it is in your Drive rather than a shared database. A plan that says `Cape Town, February, $4,200` is also not the kind of secret that a lost key is worth trading for.",
          "The things that genuinely are secret - your Gemini API key, for one - are encrypted, and they never go to Drive at all. That is the next question.",
        ],
      },
      {
        q: "What about my Gemini API key and anything else sensitive?",
        a: [
          "Sealed with AES-GCM and kept in your browser's own storage on that device. Never written to Drive, never sent anywhere except Google's Gemini endpoint when you ask the assistant something.",
          "The key that seals it is generated in your browser, marked non-extractable, and stored in IndexedDB - meaning the browser will use it to decrypt but will not hand the raw key back to any code, including Anno's.",
          "If you set a passphrase, the sealing key is derived from it with PBKDF2 at 310,000 iterations instead, and the passphrase is never stored. That means nobody with the device can read the key without it, and it also means that if you forget the passphrase the API key is gone and you paste a new one. That is the trade, and it is deliberate.",
          "Because it is per device, connecting Gemini on your laptop does not connect it on your phone. You paste the key again there.",
        ],
      },
      {
        q: "Can you read my plan? Can Vercel? Can Google?",
        a: [
          "Me, no. I would need your Google credentials, and I never see them - the sign-in happens between you and Google.",
          "Vercel hosts the files that make up the app. They see that a browser fetched the page, the same as any web host. They do not see what the page then does with your Drive, because that request never touches them.",
          "Google, yes - it is their Drive. If that is not acceptable to you, then no app that stores in Drive is acceptable to you, which is a reasonable position; run your own fork against your own storage.",
        ],
      },
      {
        q: "What permissions are you asking for, and why those?",
        a: [
          "At sign-in, one that matters: `drive.file`. Plus your name and email address, so the app can say who is signed in.",
          "`drive.file` is the narrow one. It only ever shows an app the files that app itself created. Anno can see the Anno folder and nothing else - not your documents, not your photos, not your tax returns. Even if the code were malicious it could not read them, because Google would not return them.",
          "Calendar access is asked for separately, the first time you use a calendar feature, and never if you do not. It is wider, and I will not pretend otherwise: it can read and write your calendars. It is there so Anno can pull your existing events in without you retyping them, put your plans somewhere your phone already notifies you from, and share a plan with someone by sharing a calendar.",
          "Anno writes only to calendars it made - `Anno` and `Anno shared` - and the pull explicitly skips those two so it never re-ingests its own output.",
          "Say no to calendar and everything else still works. The calendar buttons are simply the ones you do not press.",
        ],
      },
      {
        q: "How do I get my data out?",
        a: [
          "Three ways, and none of them need me.",
          "Open Drive and download the JSON file. That is everything, in a format that is readable by a person and parseable by anything.",
          "Export a single item as JSON from the item screen, or the whole year from the JSON console.",
          "Export a CSV from the Everything page. Exports always take the whole set, never just the page you are looking at.",
        ],
      },
      {
        q: "How do I delete everything?",
        a: [
          "Delete the Anno folder in your Drive, and remove Anno at myaccount.google.com/permissions. That is the whole of it - there is no account of mine to close, and no 'your data will be retained for 30 days'.",
          "If you connected Gemini, clear the browser's site data for Anno on each device, or use the disconnect button on the Storage page.",
          "Delete the `Anno` and `Anno shared` calendars too if you used those.",
        ],
      },
    ],
  },
  {
    id: "using",
    title: "Using it",
    blurb: "What the thing actually does.",
    items: [
      {
        q: "What is an item?",
        a: [
          "One thing you intend to happen in a year. A birthday, a trip, an exam, a car service, a deadline.",
          "It has a kind (what sort of thing it is), a category - event, appointment, task, project or goal - and a size: minor, normal or major. The size is there because 'get the car fixed' and 'write the certification exam' are not the same weight of thing, and a list that treats them the same is not telling you anything.",
          "On top of that it can carry money, a checklist, people, links, notes, and relationships to other items.",
        ],
      },
      {
        q: "What year does something land in?",
        a: [
          "The year in its date. Add something dated 5 January 2028 while you are looking at 2027 and it goes into 2028, and Anno switches you to that year so you can see it.",
        ],
      },
      {
        q: "How does a recurring item work?",
        a: [
          "Set an item to repeat yearly or monthly and it carries into every later year.",
          "A real system would run a job on New Year's Eve that writes next year's copies. There is no server here to run one, so the same work happens when you open a year: Anno reads the years that already exist, finds what repeats, and writes in whatever is missing.",
          "They are real copies, not ghosts. Nothing is ticked, the spend is back at zero, and the calendar event does not come with it - last year's rent being paid says nothing about this year's. Edit next year's copy freely; it does not touch this year's.",
          "Forwards only. Something added in 2027 does not appear in 2026, because nothing happened in 2026.",
        ],
      },
      {
        q: "How do budgets work?",
        a: [
          "A budget belongs to a year, or to a month inside it. The yearly one is for the shape of the year; the monthly one is for rent, airtime and Netflix, where the point is ticking off what you managed.",
          "A line can be typed in by hand or pulled from an item. Pulled from an item, it reports that item's own budget and spend rather than keeping a second copy - so when you record spending against the trip, the budget moves, and there is never a figure in two places disagreeing with itself.",
          "Income is tracked separately so the month can tell you what actually came in against what you planned to spend.",
        ],
      },
      {
        q: "What is the JSON console for?",
        a: [
          "Pasting. Describe something to any chatbot, ask for Anno's JSON shape, paste the answer in, and it creates or updates the item. The console shows you exactly what will change before you apply it.",
          "It also exports, either one item or the whole year. It is the escape hatch that means you are never stuck inside the app's own forms.",
        ],
      },
      {
        q: "Does the assistant cost me anything?",
        a: [
          "It runs on your own Gemini API key, which you get free from Google AI Studio. The free tier is generous and a planner uses very little of it.",
          "I do not have an API key in this app. There is no shared key, no pooled quota and no bill coming to me, which is also why there is no limit I need to impose on you.",
          "You can talk to it rather than type, which is the point - adding something while driving should not need a form.",
        ],
      },
      {
        q: "Does it work offline?",
        a: [
          "Partly. The app shell is cached so it opens, but reading and saving need Drive, so a year you have not loaded will not appear and changes will not save.",
          "Treat it as 'survives a tunnel', not 'works on a plane'.",
        ],
      },
      {
        q: "Why did the page reload itself?",
        a: [
          "Because a newer version shipped. A tab left open on a planner stays open for weeks, and without this it would keep running whatever shipped the day you loaded it.",
          "It saves whatever you have typed first, then reloads. It waits if you have a dialog open, and it tells you before it goes.",
        ],
      },
    ],
  },
  {
    id: "sharing",
    title: "Sharing",
    blurb: "Letting somebody else in, and taking it back.",
    items: [
      {
        q: "How does sharing work?",
        a: [
          "You add a person once, by their Google address. After that each item has a share toggle - share everything and keep a few private, or share nothing and tick the few you want them to see.",
          "They see your shared items inside their own Anno, alongside their own year. They are not looking at your file.",
        ],
      },
      {
        q: "Why does it ask for calendar access when I share?",
        a: [
          "Because sharing is built on Calendar. If you have not granted calendar access yet, the first share asks for it.",
        ],
      },
      {
        q: "Why is it built on Calendar rather than Drive?",
        a: [
          "Because of the narrow scope I chose. `drive.file` means Anno can only see files it created itself - which is exactly what makes it safe, and exactly what makes it unable to share a Drive file with somebody.",
          "Calendar can share. So a shared item travels as an event on a calendar called `Anno shared`, with the item's detail attached to it. Their copy of Anno reads the detail back out and shows it as an item.",
          "It is a real trade: the wider calendar scope buys sharing, and the narrow Drive scope stays narrow. I would rather be wide on calendars than wide on your whole Drive - and the calendar half is opt-in, so if you never share and never sync, you never grant it.",
        ],
      },
      {
        q: "Can they edit what I share?",
        a: [
          "No. They see it. They can copy it into their own year if they want their own version to work on, which then has nothing to do with yours.",
        ],
      },
      {
        q: "What happens when I unshare?",
        a: [
          "The event comes off the shared calendar and it leaves their view. If they had copied it into their own year, that copy is theirs and stays - the same as anything else somebody has already seen.",
        ],
      },
    ],
  },
  {
    id: "notifications",
    title: "Reminders",
    blurb: "What will reach you, and what will not.",
    items: [
      {
        q: "Will it notify me?",
        a: [
          "On a device where you have it open or recently open, yes - browser notifications for what is due.",
          "Away from the screen, genuinely, no. Real push notifications need a server holding a subscription and sending messages, and there is no server. I am not going to add one just for this; it would mean exactly the thing the rest of this page says Anno does not have.",
          "What works instead: put your items on your calendar. Your phone already notifies you from your calendar, reliably, with no help from me. That is the away-from-screen story and it is a better one than I could build.",
        ],
      },
      {
        q: "Can I install it like an app?",
        a: [
          "Yes. There is an install option in the app and on the Storage page rather than only the one the browser hides in its address bar.",
          "On iPhone, Safari's Share menu, then Add to Home Screen - Apple does not allow the in-page button there.",
        ],
      },
    ],
  },
  {
    id: "project",
    title: "The project",
    blurb: "Who made it and what happens to it.",
    items: [
      {
        q: "Is this free? What is the catch?",
        a: [
          "Free, and there is no catch in the sense you are checking for. There is no paid tier planned, no ads, no analytics, no telemetry, and nothing is sold - there is nothing to sell, because I do not hold anything.",
          "It costs me almost nothing to run precisely because there is no server and no storage. You are using your own Drive and, if you turn the assistant on, your own Gemini quota.",
        ],
      },
      {
        q: "Is it open source?",
        a: [
          "Yes, MIT. The whole thing is on GitHub.",
          "That is partly a promise you can check: everything this page claims about what Anno does with your data is a claim about code you can read. 'There is no backend' is not something you should take my word for.",
          "And partly so it outlives me losing interest. Fork it, point it at your own Google client, run your own copy - a fork is a complete product, not a client for something I host.",
        ],
      },
      {
        q: "What happens if you stop maintaining it?",
        a: [
          "Your year is a JSON file in your Drive that you can already open. It does not stop existing.",
          "The code is MIT and self-contained. Somebody else can run it.",
          "This is the real reason for the no-backend design. Most tools like this die and take your data with them. This one can only die in the sense that nobody updates the code.",
        ],
      },
      {
        q: "Why did you build it?",
        a: [
          "I wanted a place to plan a year that was mine - not a workspace, not a subscription, not somebody's growth funnel. Something simple and self-oriented.",
          "It turned out that the honest version of that is an app with no server at all, which is a more interesting thing to build than the planner itself.",
        ],
      },
      {
        q: "Something is broken. Where do I say so?",
        a: [
          "Open an issue on GitHub. Say what you did, what happened, and which browser - that is usually enough.",
        ],
      },
    ],
  },
];
