/*
 * Module: vault
 * Purpose: hold integration secrets on this device, sealed.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * Secrets never go to Drive. A Gemini key in the plan file would ride along
 * with every sync, every backup and every copy the user ever takes of their own
 * data, which is the opposite of what a key wants. So the plan is portable and
 * the keys are not, and that asymmetry is deliberate.
 */

import { open, seal, vaultKeyFor, type Sealed } from "./crypto";

export type SecretName = "gemini";

export type SecretState = { present: boolean; locked: boolean };

function read(sub: string | null, name: SecretName): Sealed | null {
  try {
    const raw = localStorage.getItem(vaultKeyFor(sub, name));
    return raw ? (JSON.parse(raw) as Sealed) : null;
  } catch {
    return null;
  }
}

export function secretState(sub: string | null, name: SecretName): SecretState {
  const sealed = read(sub, name);
  return { present: Boolean(sealed), locked: sealed?.by === "pass" };
}

export async function putSecret(
  sub: string | null,
  name: SecretName,
  value: string,
  passphrase?: string,
): Promise<void> {
  const sealed = await seal(value, passphrase || undefined);
  localStorage.setItem(vaultKeyFor(sub, name), JSON.stringify(sealed));
}

/** Throws with the message "locked" when a passphrase is needed and absent. */
export async function getSecret(
  sub: string | null,
  name: SecretName,
  passphrase?: string,
): Promise<string | null> {
  const sealed = read(sub, name);
  if (!sealed) return null;
  return open(sealed, passphrase);
}

export function clearSecret(sub: string | null, name: SecretName): void {
  localStorage.removeItem(vaultKeyFor(sub, name));
}

/**
 * Held for the tab's lifetime only, so a passphrase is typed once a session
 * rather than once a message. Never localStorage: that would undo the point of
 * having a passphrase at all.
 */
const session = new Map<string, string>();

export function rememberForSession(sub: string | null, name: SecretName, value: string): void {
  session.set(vaultKeyFor(sub, name), value);
}

export function recallFromSession(sub: string | null, name: SecretName): string | null {
  return session.get(vaultKeyFor(sub, name)) ?? null;
}

export function forgetSession(): void {
  session.clear();
}

/* Drop one remembered passphrase, so a wrong one can be asked for again. */
export function forgetForSession(sub: string | null, name: SecretName): void {
  session.delete(vaultKeyFor(sub, name));
}
