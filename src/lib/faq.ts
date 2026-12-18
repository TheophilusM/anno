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

/*
 * Ko-fi or Buy Me a Coffee link. The answer below only exists when this is
 * set, so a build nobody configured never ships a dead tip jar - and an app
 * whose whole pitch is "there is no catch" never mentions money by accident.
 */
const SUPPORT = process.env.NEXT_PUBLIC_SUPPORT_URL?.trim() ?? "";

export const FAQ: Section[] = [
  {
    id: "data",
    title: "Your data",
    blurb: "Where your plans live, how to back them up and who can see them.",
    items: [
      {
        q: "Can I plan without a Google account?",
        a: [
          "Yes. Choose Plan on this device to start with an empty year. This browser keeps the plans. Closing the planner leaves them here for next time.",
          "Clearing site data, changing browsers or losing the device can cost you that copy. Download a backup from Settings before you switch.",
          "Explore a sample year opens a separate demo. You can edit the examples without changing your own plans.",
        ],
      },
      {
        q: "Where does Anno save my year if I sign in with Google?",
        a: [
          "Where Continue with Google is available, signing in opens a planner in your own Google Drive. Look for the Anno folder. Each year has a readable file, such as anno-2027.json.",
          "Your browser keeps a draft while a save is pending. Device plans and the demo are separate. To copy a device year, connect Google Drive, then choose Review device copy under Storage and recovery in Settings. Check the account and confirm each year separately. Existing Drive entries take priority. Your original stays in this browser, and later edits to the two copies are independent.",
        ],
      },
      {
        q: "How do I recover an older year file?",
        a: [
          "Open the year and choose Version history under Storage and recovery in Settings. Only earlier versions still available in your Drive appear. Google can remove older versions automatically.",
          "Keep and preview tells Drive to keep that version until you delete it. It uses Drive storage even if you cancel. Check the preview before replacing the year. Anno downloads a backup first and saves the restored year as a new version. Calendar events stay as they are.",
        ],
      },
      {
        q: "Do you have a server that sees my plan?",
        a: [
          "No. Vercel serves the app. Anno has no server or database for your plans. When you use Drive, Calendar or Gemini, your browser contacts Google directly.",
        ],
      },
      {
        q: "Is my data encrypted?",
        a: [
          "Anno keeps plans, drafts and downloaded backups as readable text. Anyone who can open a backup can read the names, notes and figures in it. Keep those files somewhere private.",
          "Your browser profile protects access to device plans. Your Google account controls access to files in Drive. The Gemini key has separate protection.",
        ],
      },
      {
        q: "Where is my Gemini API key kept?",
        a: [
          "Anno encrypts the key in this browser and sends it to Google when you connect or use Gemini. The key stays out of your year files and backups. Connect it separately on each device.",
          "You can add a passphrase. Anno remembers it in memory for the session. If you forget it, remove the key in Settings and connect it again.",
        ],
      },
      {
        q: "Does Anno keep me signed in?",
        a: [
          "Only if you ask it to. The sign-in screen has a box marked Stay signed in, and it is off until you tick it. Leave it alone and a reload asks you to click Continue again, because the token Google issues is held in memory and nothing else.",
          "Tick it and that token is encrypted with a key held in this browser that no script can read, then kept in session storage for the open tab so a reload does not sign you out. It goes when the tab closes, when the token expires after about an hour, or when you untick the box. It does not survive closing the browser, and it is off by default because browsers write session storage to disk in order to restore tabs.",
        ],
      },
      {
        q: "Can you read my plan? Can Vercel? Can Google?",
        a: [
          "I do not receive a copy of your plans. Vercel handles page requests, including their web addresses. The contents of the year file go directly between your browser and Drive if you use it.",
          "Google receives the data you send to Drive, Calendar and Gemini. To keep your plans in this browser, choose Plan on this device and leave those services disconnected.",
        ],
      },
      {
        q: "What permissions are you asking for, and why those?",
        a: [
          "Google sign-in asks for your basic profile and email address, plus drive.file so Anno can manage the files it creates.",
          "Calendar is optional. Google asks separately for permission to read and write calendars. Anno reads the calendars you select for import and uses two dedicated calendars for publishing and sharing. You can decline and keep planning.",
        ],
      },
      {
        q: "How do I get my data out?",
        a: [
          "For a full backup, open Storage and recovery in Settings and download the year. It includes the plans and budgets. Repeat for each year you want to keep. You can also download the file from Drive if you use Google.",
          "Open Storage and recovery in Settings for the same year and choose Restore backup. Check the plan and budget counts. Anno downloads your current year before replacing it. Google Calendar and sharing links are never taken from another file.",
          "For a spreadsheet, filter Everything and choose CSV. It includes all matching plans across every page. Use the JSON tool to exchange individual plans.",
        ],
      },
      {
        q: "How do I delete everything?",
        a: [
          "Close the planner, then clear Anno's site data in each browser you used. That removes device plans, the demo, drafts and stored keys. Delete any backups you downloaded separately.",
          "If you used Google, also remove the Anno folder from Drive, the Anno and Anno shared calendars, and Anno's access in your Google account. Copies other people already made remain theirs.",
        ],
      },
    ],
  },
  {
    id: "using",
    title: "Using it",
    blurb: "Dates, preparations, spending and changes to your plans.",
    items: [
      {
        q: "Where do I start?",
        a: [
          "The year is your home screen. Pick a month to see what you have planned. A trip from 27 February to 6 March appears in both months. Its cost counts once, in February.",
          "A trip crossing New Year shows in both years. Preparation appears in the month it is due, even for a plan next year. Open the linked original to make changes.",
          "Open a month in Everything to see plans starting or continuing, tasks with deadlines and unpaid amounts due. A plan appears once even if it has several deadlines. Costs and spending count in its starting month. Open a linked plan in its original year, then go back to the same filters, page and scroll position in this tab.",
        ],
      },
      {
        q: "What does Review count?",
        a: [
          "Review tracks dated plans you finished, plans you moved and past dates. An open bill counts as missed once its deadline passes. A past event with nothing left to do counts as passed. Only Mark done confirms completion.",
          "Someday plans count towards spending but have no completion deadline. Monthly costs belong to the month a plan starts.",
        ],
      },
      {
        q: "Can I try a different date before I commit?",
        a: [
          "Open a dated plan and choose What if. Try a different day or amount to see the effect on the months, budgets and other plans that overlap those dates. A trip keeps its length. The savings comparison uses your forecast pay schedule and shows the next payday total across plans. A separate payment deadline stays fixed.",
          "Anno checks appointment times, preparation dates and monthly budgets with income. If dates overlap, What if looks for an opening in the next 31 days.",
          "You can also move open task deadlines by the same number of days. Leave that option off for fixed deadlines. Completed tasks keep their original dates. Nothing changes until you choose Apply.",
        ],
      },
      {
        q: "What is an item?",
        a: [
          "In Add plan, choose a template to start with suggested tasks and estimated costs. Edit the days before the start or clear a task to skip it. Estimates are kept separate from payments.",
          "One plan, such as a birthday, a trip or a bill. Give it a name and a date, or tick Someday to decide later. Undated plans appear under Someday and in Everything. They need a date before they can repeat, sync to Calendar or be shared. Add a time for an appointment or an end date for a trip. You can fill in people, costs and notes later.",
          "A checklist is for getting ready. Choose Set deadline on a task, then pick a date or count back one, two or four weeks from the plan. The month it falls in shows that task even when the plan happens later. Without a deadline, Anno uses the plan's start date. You can finish booking the flights today and mark the trip itself done when you get back.",
        ],
      },
      {
        q: "What year does something land in?",
        a: [
          "Its start date decides. Add a plan for 5 January 2028 while looking at 2027 and Anno opens 2028. Each planner remembers the last year you opened in this browser.",
          "You can move a single plan to another year by changing the date. Recurring plans and plans published or shared through Calendar have to stay in their original year while linked.",
        ],
      },
      {
        q: "How does a recurring item work?",
        a: [
          "Monthly plans fill the remaining months of the year straight away. Monthly and yearly plans carry forward when you open a later year. A payment due on the 31st falls on the last day of shorter months.",
          "Each copy starts with an open checklist and no spending, shared copy or Calendar event. You can change one occurrence or apply an edit from that point forward in the open year.",
          "Delete one occurrence to skip it. To stop future repeats, open the last one you want to keep and choose End series here under More. Later copies with spending, edits or links stay as separate plans.",
        ],
      },
      {
        q: "How do budgets work?",
        a: [
          "Money shows what you planned to spend and how much you have spent. Choose a month or the whole year. You can see those totals before creating a budget.",
          "Choose your next payday and pay frequency under My planner in Settings or in Money under Forecast. Confirm schedule saves both for this planner in this browser. Until then, Forecast shows a preview and other screens use your last confirmed schedule or an estimate. On a phone, tap Pay schedule to edit it. The next payday advances automatically. Unpaid balances, including completed activities, are divided over available paydays through the payment due date or plan start. Costs due sooner appear under Needed now. It deducts money set aside on each plan and leaves out other currencies and standalone budget expenses.",
          "Under Expenses, enter the total you have set aside for that plan. Use savings when recording a payment to reduce the amount reserved. Removing that expense puts the money back. A fully funded plan still needs paying. Savings and payment dates stay off the shared calendar.",
          "Mark done finishes an activity. Under Expenses you can set a separate payment date, record payments or mark the balance settled if the final cost was lower. Settling a linked budget line settles the plan in every budget. Reopen payment to bring the balance back.",
          "Create a budget to add income and everyday expenses. Include the plans for that period or use From the year to bring them in later. A linked expense follows the plan, so entering the hotel deposit on a trip also updates the budget.",
          "Use Undo to step back through up to ten plan edits, date changes, task updates, budget changes or deletions. Undo a move between years before making another change. Dismiss, reload, changing years and other actions such as imports or publishing clear this history. Restored deleted plans stay private.",
          "Left in hand is income received less actual spending. If you delete a linked plan, the budget keeps its last figures as a separate line.",
        ],
      },
      {
        q: "Can I use a currency other than dollars?",
        a: [
          "Yes. Settings lists every currency your browser knows, and the choice applies to every amount in that year. The dropdown has a search box because the list is long.",
          "Anno only changes how amounts are written. It does not convert anything: 100 dollars becomes 100 of whatever you pick, with the same number. There is no exchange rate in Anno and inventing one would be worse than leaving the number alone.",
        ],
      },
      {
        q: "I plan the same thing every year. Do I have to type it twice?",
        a: [
          "No. Open the plan and choose Duplicate. The add dialog opens filled in from it, including the checklist steps and the cost breakdown, and you change the date and whatever else differs.",
          "What the original did stays with the original: money already spent, steps already ticked, and the deadlines on those steps, which were set against the old date. For something that repeats on a fixed cadence, set Repeats on the plan instead and Anno carries it forward itself.",
        ],
      },
      {
        q: "What is the JSON console for?",
        a: [
          "Use JSON to copy a plan out or bring plans in. You can paste a list and review the proposed changes before applying them. To back up the whole year, including your budgets, use Settings.",
        ],
      },
      {
        q: "What does the assistant see and what can it change?",
        a: [
          "The assistant is optional. Connect your own Gemini API key under Assistant in Settings. Usage counts against your Google quota and may cost money depending on your account.",
          "When you send a message, Gemini receives the conversation and a list of up to 60 plans in date order, including their titles, dates, kinds and IDs. A plan marked private in Sharing can still appear in that list.",
          "You can attach up to three pictures. Remove any you want to keep private before sending. Google Gemini receives the pictures with that message. Anno leaves them out of later messages and year files. Details read from a picture can still appear in a reply or a plan.",
          "You can also pick which Gemini model answers. The list is whatever your own key can reach, and the default is chosen for you if you do not pick one.",
          "The assistant can add a plan to the open year. Anno asks before changing or deleting an existing plan, or adding one to another year. Check the proposed changes before confirming.",
        ],
      },
      {
        q: "What happens when I dictate instead of typing?",
        a: [
          "The microphone button uses your browser's own speech recognition. Where that happens depends on the browser, not on Anno: Chrome and Edge send the audio to Google to be transcribed, Safari does it on the device, and Firefox does not offer it at all.",
          "Anno never records or keeps the audio. What you see in the box is the transcript, and nothing is sent anywhere until you send the message.",
        ],
      },
      {
        q: "Does it work offline?",
        a: [
          "Device plans and the sample year can be edited offline while Anno is open. Reopening the app offline depends on what your browser has cached.",
          "Anno can reopen a recent Drive year on this device from an encrypted copy up to seven days old. Unsaved drafts take priority. When you reconnect, Anno retries the save and refreshes incomplete years. If a conflict needs your decision, resolve it before refreshing. Calendar, Gemini and years without a local copy need a connection.",
        ],
      },
      {
        q: "What if a save fails or another device changed my year?",
        a: [
          "Keep this tab open. Try Retry save when your connection is back. For a second copy of your edits, download a backup in Settings.",
          "If the saved year changed elsewhere, choose Download edits and open latest. Anno downloads your edits before opening the latest version. Compare the two and bring over the changes you want to keep. They do not merge automatically.",
        ],
      },
      {
        q: "Why did the page reload itself?",
        a: [
          "A new version was available. Anno shows a countdown and checks that the year is saved before reloading. The update waits while you have a form dialog open or a save problem to resolve.",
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
          "An invitation gives someone read access to the whole Anno shared calendar, including past years and future additions. Review invitation checks the calendar across all years and flags costs and notes on published copies. Check task names, links and other text too.",
          "To withdraw a plan first, choose Review or stop sharing, then More and Stop sharing. Manage unlinked entries in Calendar. Review again after changes. Anno checks the calendar once more before sending.",
          "They see your shared items inside their own Anno, alongside their own year. They are not looking at your file.",
        ],
      },
      {
        q: "Can I share a plan without showing what it cost?",
        a: [
          "Yes. The confirmation before you share has a Keep back section, with what it costs and your notes as separate choices.",
          "Anything you keep back is left out of the copy entirely rather than hidden at the other end, so there is nothing on the calendar for anyone to read it back out of - not the other person, not an app they have connected to their Google account.",
          "When you share again, anything you held back on any selected plan starts checked for the whole group. Review those choices before publishing. Check for sensitive details inside other fields such as task names and links.",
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
          "With device reminders enabled, Anno checks all loaded years while the app is running. If the tab was asleep, a reminder can still appear later that day.",
          "With Google Drive, enable sync under Calendar and reminders in Settings. Anno checks Drive before changing Calendar. If another device changed a year, refresh to load the latest plans. Settings shows the last successful sync on this device. Anno updates dates, titles and popups on linked events and keeps selected extra reminders in your personal Anno calendar. Updates run after saves while connected. Use Sync now to reconnect. Pause leaves existing events in place. To remove future extra alerts, clear their choices on the device that enabled them while sync is on and wait for the update.",
          "Settings also offers preparation and payment alerts a day ahead, plus Monday summaries. Download the reminders for a year and import them into a private calendar. This is a snapshot. Replace it after edits or payments.",
          "For alerts when Anno is closed, publish the plan to Calendar and enable notifications there.",
        ],
      },
      {
        q: "Can I install it like an app?",
        a: [
          "Yes. There is an install option in the app and under Settings rather than only the one the browser hides in its address bar.",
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
        q: "What does Anno mean?",
        a: [
          "It is Latin for \"in the year\". Not an abbreviation and not a made-up startup word - it is the word sitting inside anno domini, annual, anniversary and annals, which are all about the same thing: a year, and the keeping of it.",
          "The grammar is the part that made it the right name. Annus is a year. Anno is the form that means in it - a year you are inside rather than one you are looking at from outside. That is the whole idea of the app in one word.",
          "It is also short, it is spelled the way it sounds in most languages, and it means roughly the same thing in all of them, which mattered because this was never meant to be an app for one country.",
        ],
      },
      {
        q: "Is this free? What is the catch?",
        a: [
          "Free, and there is no catch in the sense you are checking for. No paid tier planned, no ads, and nothing is sold - there is nothing to sell, because I do not hold anything of yours." +
            (SUPPORT ? " There is a tip jar, answered below, and that is the only place money comes up anywhere in the project." : ""),
          "Two things do measure something, and I would rather name them than let you find them in the source. Vercel Web Analytics counts page views, and Speed Insights measures how quickly pages load. Both are cookieless, neither follows you to other sites, and neither can see a plan - what they report is that a page was opened, roughly from where, and how fast it rendered.",
          "Nothing about what is in your year reaches them, because your plans never travel anywhere except between your browser and your own Google account. That is the part that matters, and it is enforced by there being no server to send them to.",
          "It costs me almost nothing to run precisely because there is no server and no storage. You are using your own Drive and, if you turn the assistant on, your own Gemini quota.",
        ],
      },
      ...(SUPPORT
        ? [
            {
              q: "Can I buy you a coffee?",
              a: [
                `If you want to, the link is ${SUPPORT}. It is a tip jar, not a price.`,
                "Nothing in the app changes either way. There is no supporter tier, no feature behind it, no badge, and the app never learns whether you clicked it - it is a link on this page and nothing else.",
                "What it goes towards is the domain, which is about twelve dollars a year. Hosting is free at this size and the storage is your own Drive, so that is genuinely the whole running cost.",
                "Use it for a year first. If it has not earned it by then, it has not earned it.",
              ],
            },
          ]
        : []),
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
