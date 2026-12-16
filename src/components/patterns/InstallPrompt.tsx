"use client";

/*
 * Module: InstallPrompt, InstallCard
 * Purpose: offer to install Anno from inside Anno, not from a browser menu.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Chrome and Edge fire beforeinstallprompt and let the page hold onto it and
 * fire it later from a button of its own, which is what the banner does. Safari
 * fires nothing and never will, so on iOS the only honest thing is to say where
 * the button is in their browser rather than show one that cannot work.
 *
 * Dismissal is remembered, because an offer that comes back every visit stops
 * being an offer. It is kept in localStorage rather than in the plan file on
 * purpose: whether this device has the app installed is a fact about this
 * device, and syncing it to Drive would hide the banner on a laptop because
 * somebody tapped Not now on a phone.
 */

import { useEffect, useState } from "react";
import { Check, Download, Share, SquarePlus, X } from "lucide-react";
import { Button, Card, CardHead } from "@/components/ui/primitives";

const DISMISSED = "anno.install.no";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function standalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // Safari's own flag, which predates the standard and is still the only
    // way to tell on an iPhone.
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isApple(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && /safari/i.test(navigator.userAgent);
}

/** Everything the two surfaces need to know, worked out once. */
function useInstall() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [apple, setApple] = useState(false);

  useEffect(() => {
    setInstalled(standalone());
    setApple(isApple());

    const grab = (e: Event) => {
      // Without this the browser shows its own bar in its own place and the
      // event is gone, so the button in the page would have nothing to fire.
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setEvent(null);
    };

    window.addEventListener("beforeinstallprompt", grab);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", grab);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  async function install(): Promise<boolean> {
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null);
    return outcome === "accepted";
  }

  return { event, installed, apple, install };
}

export function InstallPrompt() {
  const { event, installed, apple, install } = useInstall();
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    setHidden(localStorage.getItem(DISMISSED) === "1");
  }, []);

  if (installed || hidden || (!event && !apple)) return null;

  function dismiss() {
    localStorage.setItem(DISMISSED, "1");
    setHidden(true);
  }

  return (
    <div className="flex items-center gap-3 rounded-[12px] border border-primary/20 bg-primary px-4 py-3 text-white shadow-sm sm:px-5">
      <div className="hidden shrink-0 rounded-lg bg-card/10 p-2 sm:block">
        <Download size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-bold tracking-tight">Keep Anno on your screen</div>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-white/70">
          {apple ? (
            <>
              Tap <Share size={12} className="inline align-[-1px]" /> in Safari, then{" "}
              <span className="font-semibold text-white">Add to Home Screen</span>. It opens
              like any other app after that.
            </>
          ) : (
            "Installs as its own app, opens without the browser around it, and still keeps everything in your own Drive."
          )}
        </p>
      </div>
      {!apple && (
        <Button
          size="sm"
          onClick={() => void install()}
          className="shrink-0 border-white/25 bg-card/10 text-white hover:bg-card/20"
        >
          Install
        </Button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="shrink-0 rounded-lg p-1.5 text-white/50 transition-colors hover:bg-card/10 hover:text-white"
      >
        <X size={16} />
      </button>
    </div>
  );
}

/**
 * The same offer, on the Storage page, where it stays after the banner has
 * been dismissed. Somebody who said Not now in January should still be able
 * to find it in March.
 */
export function InstallCard() {
  const { event, installed, apple, install } = useInstall();
  const [bannerOff, setBannerOff] = useState(false);

  useEffect(() => setBannerOff(localStorage.getItem(DISMISSED) === "1"), []);

  return (
    <Card>
      <CardHead
        title="As an app"
        subtitle="On the phone, on the desktop"
        right={
          installed ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <Check size={12} /> Installed
            </span>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        {installed ? (
          <p className="text-[13px] leading-[1.7] text-muted-foreground">
            You are running the installed app. It works without a connection for anything
            already loaded, and writes to Drive the moment there is one again.
          </p>
        ) : (
          <>
            <p className="text-[13px] leading-[1.7] text-muted-foreground">
              Anno installs from the browser straight to the home screen or the dock - no
              store, no download, no account beyond the Google one you already signed in
              with. It is the same app, without a browser wrapped around it.
            </p>

            {apple ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-primary/15 bg-muted px-3.5 py-3">
                <SquarePlus size={16} className="mt-0.5 shrink-0 text-primary" />
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  On an iPhone it is Safari&apos;s own control: the share button, then{" "}
                  <span className="font-semibold text-foreground">Add to Home Screen</span>.
                  Safari gives a page no way to do it for you, so there is no button here
                  that would work.
                </p>
              </div>
            ) : event ? (
              <Button variant="primary" className="mt-4" onClick={() => void install()}>
                <Download size={15} /> Install Anno
              </Button>
            ) : (
              <p className="mt-4 rounded-lg bg-muted px-3 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
                This browser has not offered an install yet. Chrome and Edge usually do once
                a site has been used a couple of times, and the icon also appears at the
                right-hand end of the address bar. Firefox does not install web apps on the
                desktop at all.
              </p>
            )}

            {bannerOff && (
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem(DISMISSED);
                  setBannerOff(false);
                }}
                className="mt-4 text-[12.5px] font-semibold text-[var(--info)] hover:underline"
              >
                Show the reminder at the top of the page again
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
