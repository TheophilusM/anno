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
const BASE = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

const CALENDAR = "https://www.googleapis.com/auth/calendar";

const TOKEN_KEY = "anno.token";
const CAL_TOKEN_KEY = "anno.token.cal";
const CAL_GRANTED_KEY = "anno.cal.ok";
const ACCOUNT_KEY = "anno.account";

export type TokenState = { token: string; expiresAt: number };

type TokenClient = {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
};

type GisTokenResponse = {
  access_token?: string;
  expires_in?: number;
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
    el.onerror = () => reject(new Error("Could not reach Google sign in."));
    document.head.appendChild(el);
  });
  return scriptPromise;
}

const clients = new Map<string, TokenClient>();
let pending: ((r: GisTokenResponse) => void) | null = null;

async function getClient(scope: string): Promise<TokenClient> {
  await loadGis();
  const found = clients.get(scope);
  if (found) return found;
  const made = window.google!.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope,
    callback: (response) => pending?.(response),
    error_callback: (error) => pending?.({ error: error?.type ?? "popup_closed" }),
  });
  clients.set(scope, made);
  return made;
}

function requestToken(prompt: string, scope = BASE, key = TOKEN_KEY): Promise<TokenState> {
  return new Promise(async (resolve, reject) => {
    const c = await getClient(scope);
    pending = (response) => {
      pending = null;
      if (response.error || !response.access_token) {
        reject(new Error(response.error ?? "No token returned."));
        return;
      }
      const state: TokenState = {
        token: response.access_token,
        expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000 - 60_000,
      };
      sessionStorage.setItem(key, JSON.stringify(state));
      resolve(state);
    };
    c.requestAccessToken({ prompt });
  });
}

function cachedToken(key = TOKEN_KEY): TokenState | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const state = JSON.parse(raw) as TokenState;
    return state.expiresAt > Date.now() ? state : null;
  } catch {
    return null;
  }
}

/** A valid token for the base scopes, refreshed without a popup where Google allows it. */
export async function accessToken(): Promise<string> {
  const cached = cachedToken();
  if (cached) return cached.token;
  try {
    const state = await requestToken("");
    return state.token;
  } catch {
    const state = await requestToken("consent");
    return state.token;
  }
}

/** Whether this person has granted calendar access at some point. */
export function calendarGranted(): boolean {
  try {
    return localStorage.getItem(CAL_GRANTED_KEY) === "1";
  } catch {
    return false;
  }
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
  const state = await requestToken("consent");
  const profile = await fetchProfile(state.token);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(profile));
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

export function signOut() {
  sessionStorage.removeItem(CAL_TOKEN_KEY);
  const cached = cachedToken();
  if (cached && window.google) {
    window.google.accounts.oauth2.revoke(cached.token);
  }
  sessionStorage.removeItem(TOKEN_KEY);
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
