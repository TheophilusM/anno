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

const UPDATED = "18 December 2026";

type Block = { heading: string; paragraphs: string[] };

const POLICY: Block[] = [
  {
    heading: "Summary",
    paragraphs: [
      "Anno is a personal year planner. This privacy policy explains what personal information Anno collects, how that information is used, where it is stored, who it is shared with, how long it is kept, and how you can delete it.",
      "Anno has no application server and no database. The app runs entirely in your web browser and communicates directly with Google's APIs using your own Google account. You can keep plans in this browser or connect your own Google Drive. The developer of Anno does not receive, store or have any access to the contents of your plans.",
    ],
  },
  {
    heading: "Information Anno collects and how it is used",
    paragraphs: [
      "Google account information. When you sign in with Google, Anno receives your Google account identifier, your email address, your name and your profile picture. This information is used only to identify which account is signed in, to keep each account's plans separate, and to display your account in the app. It is held in your browser for the length of your session and is not transmitted to the developer or to any third party.",
      "Your plans. The content you enter, such as titles, dates, times, budgets, notes, checklists and the people you choose to share with, is saved in this browser or, if you connect Google Drive, in your own Drive. It is processed in your browser so the app can display it. It is never sent to the developer.",
      "Google Drive data. Anno uses the drive.file permission, which grants access only to files that Anno itself creates, plus any file you explicitly open with it. Anno creates a folder named Anno and one JSON file per planning year inside it. Anno cannot access any other file in your Google Drive and does not request permission to do so.",
      "Google Calendar data. Calendar permission is requested separately, and only at the moment you first use a calendar feature. If you do not use calendar features, this permission is never requested. When granted, Anno creates calendars named Anno and Anno shared, writes your dated plans to them as events, and manages sharing of the Anno shared calendar. If you choose to import existing events, Anno reads events from your calendars so it can show them to you for selection. If you turn on reminder sync, Anno reads its personal Anno calendar, updates linked events and adds, updates or removes upcoming extra reminder events containing plan and task titles and dates. Your sync preference is stored in this browser. Calendar data is used for these purposes only.",
      "Technical and usage information. The website is hosted by Vercel, which provides Web Analytics and Speed Insights. These record that a page was requested, an approximate country, and how long the page took to render. They are cookieless, they do not track you across other websites, and they cannot see the contents of your plans, because your plans are never transmitted to the website's host.",
    ],
  },
  {
    heading: "How your information is stored and protected",
    paragraphs: [
      "Your plans are stored in your own Google Drive account, under your own Google credentials, protected by Google's security and by whatever protections you have enabled on your Google account. The developer holds no copy.",
      "If you choose to plan without signing in, your plans are stored in your browser's local storage on that device only. They stay there unless you sign in and choose to copy a year to your own Google Drive. Copying leaves the original in this browser. Clearing your browser data will delete them, so the app provides an export you can save as a backup.",
      "While saving to Drive, Anno keeps a draft and the last saved version of the year in this browser so it can recover changes and compare edits from different devices. Anno clears the draft after a successful save or when you discard it. Clearing site data removes unsaved drafts.",
      "For offline access, Anno can also keep a copy of each Drive year it reads in this browser, encrypted with a device key. It rejects copies older than seven days when opening them. Signing out removes this account's offline copies from the browser. Clearing site data also removes them.",
      "Your payday, pay frequency and forecast end year are stored in this browser for each planner. Clearing site data removes those preferences.",
      "Access tokens issued by Google are held in memory for the duration of your session and are not written to disk, unless you tick \"Stay signed in\" on the sign-in screen. If you tick it, the token is encrypted with a key held in this browser that no script can read, and kept in session storage for the open tab so that reloading does not sign you out. It is discarded when the tab closes, when the token expires, or when you untick the box. Browsers may write session storage to disk in order to restore tabs, which is why this is off until you choose it.",
      "If you connect Gemini, Anno encrypts your API key in this browser with a device key or a passphrase you choose. Your browser sends the key to Google to verify it, list models and use the assistant. You can remove it in Settings. The key stays out of your Drive files and backups.",
    ],
  },
  {
    heading: "How information is shared",
    paragraphs: [
      "Anno does not sell or rent your data, use it for advertising or train models with it.",
      "The assistant is optional. When you send a message, your browser sends Google Gemini the conversation, any pictures attached to that message and a list of up to 60 plans from the open year. The list includes titles, dates, kinds and IDs, even for plans you have kept private in Sharing. Gemini also receives the results of actions it requests.",
      "You can remove a picture before sending. Anno does not save pictures in your year file or include them in later messages. Information read from a picture may appear in the conversation or a plan you add. Google's terms for your Gemini account govern how Google handles these requests.",
      "When you share a year, the plans you select are written as events to a Google calendar and access is granted to the people you name, using Google Calendar's own permission system. When you use dictation, speech recognition is performed by your own web browser and its vendor.",
      "Anno's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.",
    ],
  },
  {
    heading: "Data retention and deletion",
    paragraphs: [
      "Because the developer stores none of your data, there is no retention period on the developer's side. Your plans remain in your Google Drive for as long as you keep them there, under your control. If you choose Keep and preview in version history, Google Drive retains that version until you delete it, even if you cancel the restore. It counts towards your Drive storage.",
      "You can delete your data at any time by deleting the Anno folder or its files from your Google Drive, and by deleting the Anno and Anno shared calendars from Google Calendar. Deleting the Anno shared calendar immediately removes access for everyone you shared it with. Device-only plans are removed by clearing your browser's site data for this website.",
      "You can revoke Anno's access to your Google account at any time at myaccount.google.com, under third-party apps with account access. Revoking access takes effect immediately and does not require any action by the developer.",
    ],
  },
  {
    heading: "Your choices",
    paragraphs: [
      "You can use Anno without signing in to Google at all, by choosing to plan on your device. You can use Anno with Google Drive only and never grant calendar permission. The assistant is off unless you supply your own API key. You can export a complete copy of your data at any time from the Settings page, in the same JSON format Anno uses.",
    ],
  },
  {
    heading: "Children",
    paragraphs: [
      "Anno is not directed at children under 13, and the developer does not knowingly collect personal information from children under 13. Because the developer collects no plan data at all, any such information would reside solely in the child's own Google account.",
    ],
  },
  {
    heading: "Changes to this policy",
    paragraphs: [
      "If this policy changes in a way that affects how your data is handled, the date at the top of this page will be updated. Anno is open source, so every change to this policy and to the code that it describes is recorded in the public commit history of the project repository.",
    ],
  },
  {
    heading: "Contact",
    paragraphs: [
      "For questions about this privacy policy or about how Anno handles your data, open an issue on the project repository at github.com/TheophilusM/anno, or contact the developer at the support email shown on the Google consent screen when you sign in.",
      "To report a security vulnerability, please use the private reporting process described in the project's security policy rather than a public issue.",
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
