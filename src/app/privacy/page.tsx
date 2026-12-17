/*
 * Module: Privacy
 * Purpose: the published privacy policy, naming exactly what Anno asks Google
 *          for and what becomes of it.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-17
 *
 * Google requires this to sit on the same domain as the home page, to be
 * linked from it, and to be the same URL given on the consent screen. It is
 * also the document the app is held to: what is written here is the limit of
 * what Anno is allowed to do with anybody's data, so it says what the code
 * does and nothing more generous.
 *
 * Deliberately a server component. Nothing on it needs to run in the browser,
 * and a policy that renders without JavaScript is one more thing that cannot
 * quietly fail.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Code } from "lucide-react";
import { AnnoMark } from "@/components/AnnoMark";

const REPO = "https://github.com/TheophilusM/anno";

export const metadata: Metadata = {
  title: "Privacy - Anno",
  description:
    "What Anno asks your Google account for, where your plans are stored, and what never leaves your own account.",
};

const UPDATED = "17 December 2026";

type Block = { heading: string; paragraphs: string[] };

const POLICY: Block[] = [
  {
    heading: "The short version",
    paragraphs: [
      "Anno has no server. The app runs in your browser and talks to Google directly, so your plans go from your own browser to your own Google account and nowhere else. There is no database of mine holding your year, because there is no database of mine at all.",
      "That is not a promise about how carefully I handle your data. It is a statement about where your data is, and you can check it: the source is public and the network requests your browser makes are visible in any developer console.",
    ],
  },
  {
    heading: "What Anno asks your Google account for",
    paragraphs: [
      "Signing in asks for four things: your OpenID identifier, your email address, your basic profile, and permission to create files in your Google Drive. The identifier and email are used to tell one signed-in account from another and to show you which account you are using. Your name and picture are shown in the app so you can see you are in the right account. None of it is sent anywhere else.",
      "The Drive permission is the scope called drive.file. It is deliberately the narrowest one Google offers for this: it lets Anno open and change files it created itself, and files you explicitly hand to it. It cannot see the rest of your Drive, and nothing in this app will ever ask it to.",
      "Calendar permission is separate and is only requested the first time you use a calendar feature. If you never sync a plan to your calendar and never share your year with anyone, Anno never asks for it. When you do grant it, it is used to create and manage calendars named Anno and Anno shared, and the events inside them. It is not used to read the rest of your calendar, except when you explicitly ask Anno to show you events so you can choose which ones to bring in.",
    ],
  },
  {
    heading: "Where your year is stored",
    paragraphs: [
      "In your own Google Drive, in a visible folder called Anno, as one readable JSON file per year. You can open it, copy it, back it up or delete it without going through this app at all. If you stop using Anno tomorrow, the file stays where it is and remains yours.",
      "If you choose Plan on this device instead of signing in, the year is kept in your browser's local storage on that device and is not sent anywhere, including to me. Clearing site data removes it, which is why the app offers a backup you can download.",
    ],
  },
  {
    heading: "What I can see",
    paragraphs: [
      "Nothing in your year. Not the titles, not the dates, not the amounts, not who you shared with. There is no mechanism by which any of it reaches me, which is a stronger statement than a policy that merely says I would not look.",
      "Two things do measure something, and both are run by Vercel, who host the site. Web Analytics counts page views and Speed Insights measures how quickly pages load. Both are cookieless and neither follows you to other sites. What they report is that a page was opened, roughly from which country, and how long it took to render. They cannot see a plan, because the plans are never sent to the page's host.",
    ],
  },
  {
    heading: "The assistant and your Gemini key",
    paragraphs: [
      "The assistant is optional and off until you connect your own Gemini API key. When you use it, the text you type or speak, along with the plans in the year you are editing, is sent to Google's Gemini API using your key, under your own quota and Google's terms. It is not sent through any server of mine.",
      "Your key is encrypted in your browser before it is stored, using a key derived from a passphrase you choose and tied to your account identifier, and it is held in your browser's own storage. It is never uploaded. If you clear your browser data you will need to connect it again, which is the trade for not holding it anywhere else.",
      "Dictation uses the speech recognition built into your browser. On Chrome and Edge that means the audio is processed by the browser vendor; on Safari it is handled on the device. Either way it is your browser's arrangement with its vendor, and the audio does not pass through Anno.",
    ],
  },
  {
    heading: "Sharing, when you ask for it",
    paragraphs: [
      "Sharing works through a Google calendar, not by sending your file anywhere. When you share, Anno creates a calendar called Anno shared in your account and gives the people you name access to it through Google's own calendar permissions. The plans you chose to share are written as events in that calendar.",
      "This means you can see and revoke access in Google Calendar itself, without relying on me to honour the request. Plans you did not pick are never written to it. Someone you have shared with can read what you shared and nothing else.",
    ],
  },
  {
    heading: "Getting your data out, and deleting it",
    paragraphs: [
      "Export from the Settings page at any time, as the same JSON the app stores. There is no lock-in because there is no store to be locked into.",
      "To delete your year, delete the file from your Google Drive, or use the app to do it. To stop Anno having any access at all, remove it from your Google account's third-party access page, which takes effect immediately and does not require me to act. If you shared a year, deleting the Anno shared calendar removes everyone's access to it.",
    ],
  },
  {
    heading: "What is never done",
    paragraphs: [
      "Your data is not sold, rented, or shared with advertisers, because none of it reaches me to sell. It is not used to train any model. It is not transferred to anyone on my behalf, and there is no analytics product in the app that can see the contents of a plan.",
      "Anno's use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use requirements.",
    ],
  },
  {
    heading: "Changes, and how to reach me",
    paragraphs: [
      "If this policy changes in a way that affects what happens to your data, the change will be in the public commit history of the repository along with the code that caused it, and this page's date will move.",
      "Questions about privacy, or anything you think this page gets wrong, belong in an issue on the repository. Security problems should go through the private reporting route described in the project's security policy rather than a public issue.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-[860px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold">
            <AnnoMark size={22} plate={false} />
            Anno
          </Link>
          <div className="flex items-center gap-1">
            <a
              href={REPO}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Code size={15} />
              <span className="hidden sm:inline">Source</span>
            </a>
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft size={15} />
              Back
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[860px] px-4 py-10 sm:px-6">
        <h1 className="text-[26px] font-bold tracking-tight sm:text-[30px]">Privacy</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">Last updated {UPDATED}</p>

        <div className="mt-8 space-y-9">
          {POLICY.map((block) => (
            <section key={block.heading}>
              <h2 className="text-[16px] font-bold tracking-tight">{block.heading}</h2>
              <div className="mt-2.5 space-y-3">
                {block.paragraphs.map((text, i) => (
                  <p key={i} className="text-[13.5px] leading-relaxed text-muted-foreground">
                    {text}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-10 border-t border-border pt-6 text-[13px] text-muted-foreground">
          The{" "}
          <Link href="/faq" className="font-medium text-primary hover:underline">
            questions page
          </Link>{" "}
          covers the same ground in more detail, including what happens if you stop using Anno.
        </p>
      </main>
    </div>
  );
}
