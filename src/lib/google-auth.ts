/*
 * Module: google-auth
 * Purpose: sign in with Google and hold an access token good for Drive.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * One consent screen covers identity and Drive, because asking twice reads as
 * two different permissions and people decline the second one. Tokens are
 * browser-only and last about an hour; there is no server and no refresh token,
 * so an expired token is re-requested silently and only falls back to a prompt
 * if Google wants the user to look at something.
 */

import { cryptoAvailable, open as unseal, seal, type Sealed } from "./crypto";

/*
 * Two sets, asked for at different times, and the reason is Google's review
 * process rather than tidiness.
 *
 * Everything in BASE is non-sensitive - drive.file included, because it only
 * ever shows an app the files it made itself. An app asking for only these can
 * be published immediately and anybody can sign in with no warning screen.
 *
 * The calendar scope is sensitive, and an unverified app asking for it gets
 * every user an "unverified app" interstitial, if Google lets them through at
 * all. Asking for it up front would therefore gate the entire app - including
 * the parts that have nothing to do with calendars - behind a review that
 * takes weeks.
 *
 * So it is asked for the first time somebody actually uses a calendar feature.
 * Everyone can sign in and plan a year today; the calendar half lights up for
 * whoever grants it.
 */
const DRIVE = "https://www.googleapis.com/auth/drive.file";

const BASE = ["openid", "email", "profile", DRIVE].join(" ");

const CALENDAR = "https://www.googleapis.com/auth/calendar";

const TOKEN_KEY = "anno.token";
const CAL_TOKEN_KEY = "anno.token.cal";
const CAL_GRANTED_KEY = "anno.cal.ok";
const ACCOUNT_KEY = "anno.account";
const KEEP_KEY = "anno.keepSession";
const KEPT_KEY = "anno.keptSession";

export type TokenState = { token: string; expiresAt: number; sub?: string };

type TokenClient = {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
};

type GisTokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            login_hint?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
export const googleConfigured = clientId.length > 0;

let scriptPromise: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const el = document.createElement("script");
    el.src = "https://accounts.google.com/gsi/client";
    el.async = true;
    el.defer = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not reach Google sign in."));
    };
    document.head.appendChild(el);
  });
  return scriptPromise;
}

/*
 * Access tokens live here and nowhere else - not sessionStorage, which was
 * where they were.
 *
 * The usual argument for memory is that any script on the origin can read
 * storage, which is true but also true of this map, so on its own it would be
 * theatre. The reason that actually applies to this app is persistence:
 * browsers write sessionStorage to disk to restore tabs. A token good for
 * somebody's Drive was therefore landing in the profile on disk, which is
 * precisely the thing lib/crypto goes to the trouble of defending against.
 * Holding it in memory keeps that promise instead of quietly breaking it.
 *
 * What it costs: a reload has no token and asks Google for a fresh one
 * silently. That is not a new code path - it is the same one that already
 * runs every hour when a token expires - but it does run more often now.
 */
const tokens = new Map<string, TokenState>();

/*
 * Keeping a session, when the person asks for it by name.
 *
 * The comment above says a token must not sit in sessionStorage, and that
 * still holds for a token put there behind somebody's back. What changed is
 * that this one is asked for: the box is off until it is ticked, and ticking
 * it is the person deciding that one less click is worth more to them than
 * the margin below.
 *
 * Two things keep that margin small. The token is sealed with the device key
 * from lib/crypto, which script cannot export, so a copy of the profile is
 * not a copy of the token. And it is sessionStorage, not localStorage, so it
 * belongs to the one tab and goes when that tab does.
 *
 * What it is not: a way to stay signed in after closing the browser. The
 * token still dies in an hour and the storage still dies with the tab. This
 * removes a click on reload, nothing more, and the wording says so.
 */
export function keepingSession(): boolean {
  try {
    return localStorage.getItem(KEEP_KEY) === "1";
  } catch {
    return false;
  }
}

export function setKeepSession(on: boolean): void {
  try {
    if (on) {
      localStorage.setItem(KEEP_KEY, "1");
      const live = tokens.get(TOKEN_KEY);
      if (live) void keepToken(live);
    } else {
      localStorage.removeItem(KEEP_KEY);
      sessionStorage.removeItem(KEPT_KEY);
    }
  } catch {
    /* A browser refusing storage simply does not keep the session. */
  }
}

function dropKept(): void {
  try {
    sessionStorage.removeItem(KEPT_KEY);
  } catch {
    /* Nothing to drop if storage is refused. */
  }
}

async function keepToken(state: TokenState): Promise<void> {
  if (!state.sub || !keepingSession() || !cryptoAvailable()) return;
  try {
    sessionStorage.setItem(KEPT_KEY, JSON.stringify(await seal(JSON.stringify(state))));
  } catch {
    /* Keeping it is a convenience, so a failure here must not break signing in. */
  }
}

/** The session back, with no popup, when the person asked for it to be kept. */
export async function resumeKept(): Promise<Profile | null> {
  const account = storedAccount();
  if (!account || !keepingSession() || !cryptoAvailable()) return null;
  try {
    const raw = sessionStorage.getItem(KEPT_KEY);
    if (!raw) return null;
    const state = JSON.parse(await unseal(JSON.parse(raw) as Sealed)) as TokenState;
    // A token for somebody else, or a dead one, is worse than none at all.
    if (state.sub !== account.sub || state.expiresAt <= Date.now()) {
      dropKept();
      return null;
    }
    tokens.set(TOKEN_KEY, state);
    return account;
  } catch {
    dropKept();
    return null;
  }
}

// Sharing reads the people and their events together. Both need the result of one popup.
const pending = new Map<string, Promise<TokenState>>();

function requestToken(prompt: string, scope = BASE, key = TOKEN_KEY, account = storedAccount()): Promise<TokenState> {
  const active = pending.get(key);
  if (active) return active;
  const request: Promise<TokenState> = loadGis()
    .then(() => new Promise<GisTokenResponse>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope,
        login_hint: account?.sub,
        callback: resolve,
        error_callback: (error) => reject(new Error(error.type ?? "popup_closed")),
      });
      client.requestAccessToken({ prompt });
    }))
    .then(async (response) => {
      if (response.error || !response.access_token) throw new Error(response.error ?? "No token returned.");
      const granted = response.scope ? response.scope.split(" ") : null;
      if (key === CAL_TOKEN_KEY && granted && !granted.includes(CALENDAR)) {
        throw new Error("Calendar access was not granted.");
      }
      // Google's consent screen lists Drive as its own checkbox, unticked by
      // default. Press Continue without it and the token looks fine until the
      // first save comes back 403, so catch it here where it can still be
      // explained rather than in the middle of writing somebody's year.
      if (key === TOKEN_KEY && granted && !granted.includes(DRIVE)) {
        throw new Error(
          "Anno saves your year to your own Drive, so it needs that permission ticked. Sign in again and allow it.",
        );
      }
      if (account && (await fetchProfile(response.access_token)).sub !== account.sub) {
        throw new Error(`Choose ${account.email} to continue with this plan.`);
      }
      if (pending.get(key) !== request) throw new Error("Signed out.");
      const state: TokenState = {
        token: response.access_token,
        expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000 - 60_000,
        sub: account?.sub,
      };
      tokens.set(key, state);
      if (key === TOKEN_KEY) void keepToken(state);
      return state;
    })
    .finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    });
  pending.set(key, request);
  return request;
}

function cachedToken(key = TOKEN_KEY): TokenState | null {
  const state = tokens.get(key);
  if (!state) return null;
  if (state.sub !== storedAccount()?.sub) return null;
  return state.expiresAt > Date.now() ? state : null;
}

/** Drop the base token so the next call fetches a fresh one. */
export function forgetToken() {
  tokens.delete(TOKEN_KEY);
  dropKept();
}

/*
 * Fetch the Google script early, so asking for a token is not waiting on a
 * network round trip.
 *
 * Google's client always opens a popup, and a browser only allows one off a
 * recent click. Loading the script inside that click spent the whole budget
 * before the popup was asked for, so it was blocked and the reload looked
 * like a sign-out even once there was a button behind it.
 */
export function preload(): void {
  if (googleConfigured) void loadGis().catch(() => {});
}

/** A valid token for the base scopes. One popup per call: see below. */
export async function accessToken(interactive = true): Promise<string> {
  const cached = cachedToken();
  if (cached) return cached.token;
  if (!interactive) throw new Error("Refresh your year to reconnect Drive before syncing reminders.");
  /*
   * This used to fall back to prompt=consent when the quiet request failed.
   * Two popups off one click cannot work - the first spends the gesture and
   * the browser blocks the second - and it turned a recoverable miss into a
   * consent screen nobody asked for. A caller that truly needs consent calls
   * signIn, which is its own click.
   */
  const state = await requestToken("");
  return state.token;
}

/** Whether this person has granted calendar access at some point. */
export function calendarGranted(): boolean {
  try {
    return localStorage.getItem(CAL_GRANTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function calendarConnected(): boolean {
  return Boolean(cachedToken(CAL_TOKEN_KEY));
}

export function forgetCalendarToken() {
  tokens.delete(CAL_TOKEN_KEY);
}

/**
 * A token that can touch Calendar, asking for the scope if this is the first
 * time. The popup needs a user gesture behind it, which is why every caller is
 * reached from a button rather than from a background refresh.
 */
export async function calendarToken(): Promise<string> {
  const cached = cachedToken(CAL_TOKEN_KEY);
  if (cached) return cached.token;

  const prompt = calendarGranted() ? "" : "consent";
  try {
    const state = await requestToken(prompt, `${BASE} ${CALENDAR}`, CAL_TOKEN_KEY);
    localStorage.setItem(CAL_GRANTED_KEY, "1");
    return state.token;
  } catch (e) {
    if (!calendarGranted()) {
      throw new Error(
        "Anno needs access to your Google Calendar for this. Nothing else changes if you say no.",
      );
    }
    throw e;
  }
}

export type Profile = {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
};

async function fetchProfile(token: string): Promise<Profile> {
  const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Google would not say who you are.");
  const body = await res.json();
  return {
    sub: body.sub,
    email: body.email,
    name: body.name ?? body.email,
    picture: body.picture ?? null,
  };
}

/** Full sign in. Shows the Google consent screen the first time. */
export async function signIn(): Promise<Profile> {
  const state = await requestToken("consent", BASE, TOKEN_KEY, null);
  const profile = await fetchProfile(state.token);
  if (storedAccount()?.sub !== profile.sub) clearCalendar();
  const owned: TokenState = { ...state, sub: profile.sub };
  tokens.set(TOKEN_KEY, owned);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(profile));
  await keepToken(owned);
  return profile;
}

/** Pick the session back up without a popup. Null if that is not possible. */
export async function restore(): Promise<Profile | null> {
  const raw = localStorage.getItem(ACCOUNT_KEY);
  if (!raw) return null;
  try {
    await accessToken();
    return JSON.parse(raw) as Profile;
  } catch {
    return null;
  }
}

function clearCalendar() {
  forgetCalendarToken();
  localStorage.removeItem(CAL_GRANTED_KEY);
  localStorage.removeItem("anno.calendarId");
  localStorage.removeItem("anno.shareCalendarId");
}

export function signOut() {
  pending.clear();
  clearCalendar();
  const cached = cachedToken();
  if (cached && window.google) {
    window.google.accounts.oauth2.revoke(cached.token);
  }
  tokens.clear();
  dropKept();
  localStorage.removeItem(ACCOUNT_KEY);
}

export function storedAccount(): Profile | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}
