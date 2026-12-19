"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { usePlan } from "@/lib/plan-store";
import { newId } from "@/lib/types";

type View = {
  path: string;
  year: number;
  target: number;
  values: Map<string, unknown>;
  top: number;
  panel: number;
};

// Keep search text in this planner's memory. History only needs an opaque key.
const Visits = createContext<Map<string, View>>(new Map());
const Current = createContext<View | null>(null);

export function PlanNavigation({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [visits] = useState(() => new Map<string, View>());
  return (
    <Visits.Provider value={visits}>
      <PlanView key={path} path={path}>{children}</PlanView>
    </Visits.Provider>
  );
}

/*
 * Filters that follow you from one screen to the next. They travel on the
 * visit entry, which is held in memory and named in the address only by an
 * opaque id - a search can be somebody's name, a diagnosis or a debt, and
 * putting it in the query string would write it into browser history and
 * into any link that got copied. Anno is not that kind of application.
 */
const CARRIED = ["query", "kind", "category", "weight"];

/*
 * Handed from the screen being left to the one opening. The address is not
 * reliable here: the next view can mount before the new URL has committed,
 * and we would read the old one's via. This is set and consumed in the same
 * navigation, so it never outlives it.
 */
let handoff: Map<string, unknown> | null = null;

function PlanView({ path, children }: { path: string; children: ReactNode }) {
  const { year, visitYear } = usePlan();
  const visits = useContext(Visits);
  const [view] = useState<View>(() => {
    const saved = visits.get(window.history.state?.annoView);
    if (saved?.path === path) return saved;
    const via = new URLSearchParams(window.location.search).get("via");
    const from = via ? visits.get(via) : undefined;
    const target = path === "/item" ? from?.target : undefined;
    const carried = handoff ?? from?.values;
    handoff = null;
    const values = new Map();
    for (const name of CARRIED) if (carried?.has(name)) values.set(name, carried.get(name));
    return { path, year: target ?? year, target: year, values, top: 0, panel: 0 };
  });
  const [opening, setOpening] = useState(view.year !== year);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    if (!opening) return;
    let live = true;
    void visitYear(view.year).then(ok => {
      if (!live) return;
      setFailed(!ok);
      setOpening(false);
    });
    return () => { live = false; };
  }, [opening, view, visitYear]);

  useLayoutEffect(() => {
    if (opening || failed || (!view.top && !view.panel)) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector("main")?.scrollTo(0, view.top);
      document.querySelector("[data-plan-panel]")?.scrollTo(0, view.panel);
    });
    return () => cancelAnimationFrame(frame);
  }, [opening, failed, view]);
  if (opening) return <p className="p-5" role="status">Opening {view.year}...</p>;
  if (failed && year !== view.year) return (
    <p className="p-5" role="alert">Could not open {view.year}.{" "}
      <button className="underline" onClick={() => setOpening(true)}>Try again</button>
    </p>
  );
  return <Current.Provider value={view}>{children}</Current.Provider>;
}

export function useViewState<T>(name: string, initial: T | (() => T)) {
  const view = useContext(Current)!;
  const state = useState<T>(view.values.has(name) ? view.values.get(name) as T : initial);
  const value = state[0];
  useLayoutEffect(() => { view.values.set(name, value); }, [view, name, value]);
  return state;
}

export function useOpenPlan() {
  const { year, visitYear } = usePlan();
  const view = useContext(Current)!;
  const visits = useContext(Visits);
  const router = useRouter();
  return async (href: string, target = year) => {
    const via = newId("view");
    const saved = { ...view, year, target, values: new Map(view.values),
      top: document.querySelector("main")?.scrollTop ?? 0,
      panel: document.querySelector("[data-plan-panel]")?.scrollTop ?? 0 };
    if (target !== year && !await visitYear(target)) return;
    // A new visit from this entry replaces its forward history.
    visits.delete(window.history.state?.annoView);
    visits.set(via, saved);
    handoff = saved.values;
    window.history.replaceState({ annoView: via }, "");
    router.push(href + "&via=" + via + "&returnYear=" + year);
  };
}

export function useReturnView(via: string | null) {
  const visits = useContext(Visits);
  return via ? visits.get(via) : undefined;
}

export function PlanLink({ href, sourceYear, children, ...props }: React.ComponentPropsWithoutRef<"a"> & { href: string; sourceYear?: number }) {
  const open = useOpenPlan();
  return <Link {...props} href={href} onNavigate={event => {
    event.preventDefault();
    void open(href, sourceYear);
  }}>{children}</Link>;
}
