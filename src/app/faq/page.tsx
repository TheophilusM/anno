"use client";

/*
 * Module: FAQ
 * Purpose: answer what somebody wants to know before trusting an app with
 *          their year, without making them sign in to find out.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Open to everyone, signed in or not. The questions on it are mostly "where
 * does my data go", and sending somebody through a Google consent screen to
 * read the answer would be a strange way to earn trust.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
// lucide 1.x dropped the brand icons, GitHub among them. The link says
// Source and goes to the repository, so a code mark says the same thing.
import { ArrowLeft, ChevronDown, Code, Search } from "lucide-react";
import { AnnoMark } from "@/components/AnnoMark";
import { Input } from "@/components/ui/primitives";
import { FAQ } from "@/lib/faq";

const REPO = "https://github.com/TheophilusM/anno";

export default function FaqPage() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const needle = q.trim().toLowerCase();

  const sections = useMemo(() => {
    if (!needle) return FAQ;
    return FAQ.map((s) => ({
      ...s,
      items: s.items.filter(
        (i) =>
          i.q.toLowerCase().includes(needle) ||
          i.a.some((p) => p.toLowerCase().includes(needle)),
      ),
    })).filter((s) => s.items.length);
  }, [needle]);

  const hits = sections.reduce((n, s) => n + s.items.length, 0);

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

      <main className="mx-auto max-w-[860px] space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="space-y-3">
          <h1 className="text-[26px] font-semibold tracking-tight sm:text-[30px]">
            Questions, answered properly
          </h1>
          <p className="max-w-[62ch] text-[14.5px] leading-relaxed text-muted-foreground">
            Mostly these are versions of one question: what happens to my data. The
            answers are longer than a marketing page would give, including the places
            where the honest answer is a trade-off rather than a win.
          </p>
        </div>

        <div className="relative">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search the questions"
            className="pl-9"
            aria-label="Search the questions"
          />
        </div>

        {needle && (
          <p className="text-[13px] text-muted-foreground">
            {hits === 0
              ? "Nothing matches that. Ask it on GitHub and it can go on this page."
              : `${hits} ${hits === 1 ? "answer" : "answers"}`}
          </p>
        )}

        {sections.map((section) => (
          <section key={section.id} className="space-y-3">
            <div className="space-y-0.5 pt-2">
              <h2 className="text-[17px] font-semibold tracking-tight">{section.title}</h2>
              <p className="text-[13px] text-muted-foreground">{section.blurb}</p>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {section.items.map((item) => {
                const key = `${section.id}:${item.q}`;
                const isOpen = open === key || Boolean(needle);
                return (
                  <div key={key}>
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen && !needle ? null : key)}
                      aria-expanded={isOpen}
                      className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <span className="text-[14.5px] font-medium leading-snug">{item.q}</span>
                      <ChevronDown
                        size={16}
                        className={`mt-0.5 shrink-0 text-muted-foreground transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="space-y-2.5 px-4 pb-4 pr-10">
                        {item.a.map((p, n) => (
                          <p
                            key={n}
                            className="max-w-[70ch] text-[14px] leading-relaxed text-muted-foreground"
                          >
                            {p}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        <div className="rounded-xl border border-border bg-primary-soft p-5 text-[14px] leading-relaxed">
          <p className="font-medium text-foreground">Still unsure about something?</p>
          <p className="mt-1.5 max-w-[66ch] text-muted-foreground">
            Everything on this page is a claim about code you can read. If an answer
            here does not match what the code does, that is a bug worth reporting -{" "}
            <a href={REPO} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">
              open an issue
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
