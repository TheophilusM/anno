/*
 * Module: theme
 * Purpose: light or dark, chosen or inherited from the system.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 */

export type Theme = "light" | "dark" | "system";

const KEY = "anno.theme";

export function storedTheme(): Theme {
  if (typeof localStorage === "undefined") return "system";
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
}

export function systemIsDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(theme: Theme): void {
  const dark = theme === "dark" || (theme === "system" && systemIsDark());
  document.documentElement.classList.toggle("dark", dark);
  if (theme === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  window.dispatchEvent(new Event("anno-theme"));
}

/*
 * Runs before the first paint, from a script tag in the document head. Without
 * it a dark-mode user gets a white flash on every load, which is worse than
 * having no dark mode at all.
 */
export const BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark")}catch(e){}})()`;
