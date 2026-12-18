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

function PlanView({ path, children }: { path: string; children: ReactNode }) {
  const { year, visitYear } = usePlan();
  const visits = useContext(Visits);
  const [view] = useState<View>(() => {
    const saved = visits.get(window.history.state?.annoView);
    if (saved?.path === path) return saved;
    const via = new URLSearchParams(window.location.search).get("via");
    const target = path === "/item" && via ? visits.get(via)?.target : undefined;
    return { path, year: target ?? year, target: year, values: new Map(), top: 0, panel: 0 };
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
