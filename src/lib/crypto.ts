/*
 * Module: crypto
 * Purpose: keep integration secrets unreadable at rest on this device.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * WHAT THIS DEFENDS AGAINST, and what it does not. Worth reading before
 * changing anything here, because the easy mistakes all look like security.
 *
 * Defends against: someone reading the browser profile off disk, a backup, a
 * synced profile, or another signed-in account on the same machine. Those get
 * ciphertext and a key handle they cannot export.
 *
 * Does NOT defend against: script running on this origin. Nothing in a browser
 * does. If an attacker can execute in the page they can ask this module to
 * decrypt, exactly as the app does. The answer to that is the CSP and keeping
 * third-party script out, not a cleverer cipher.
 *
 * The device key is a non-extractable AES-GCM CryptoKey in IndexedDB. The
 * browser will use it and will not hand over its bytes - not to us, not to
 * anything that steals the database file.
 *
 * A key derived from the Google account id was considered and rejected. The
 * sub is a public identifier that travels in the ID token; deriving from it
 * gives every holder of the ciphertext the key as well. That is obfuscation
 * wearing the word encryption. A passphrase is the only user-specific secret
 * actually available to a browser app with no server, which is why the
 * passphrase path exists and the identifier path does not.
 */

const DB_NAME = "anno-keys";
const STORE = "keys";
const DEVICE_KEY = "device";
/*
 * OWASP's figure for PBKDF2-HMAC-SHA256. It was 310,000 when this was written
 * and the sheet now says 600,000; the number only goes up, so check it rather
 * than trust this comment. Their guidance is written for storing password
 * hashes on a server, but the threat here is the same one - somebody holding
 * the ciphertext, guessing offline, as fast as their hardware allows - so the
 * same number is the right benchmark.
 *
 * Argon2id would be the better primitive. WebCrypto does not have it, and
 * reaching for it means shipping WASM, which means putting eval back in the
 * CSP to run it. That is a worse trade than a higher iteration count.
 */
const PBKDF2_ROUNDS = 600_000;

export type Sealed = {
  v: 1;
  /** "device" or "pass", so an unlock knows which key to ask for. */
  by: "device" | "pass";
  iv: string;
  salt?: string;
  data: string;
};

/* ---- small helpers ---- */

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = "";
  for (const b of bytes) out += String.fromCharCode(b);
  return btoa(out);
}

function fromB64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export function cryptoAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.crypto?.subtle) && "indexedDB" in window;
}

/* ---- the device key, kept where script cannot export it ---- */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open the key store."));
  });
}

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error ?? new Error("Key store failed."));
      }),
  );
}

/**
 * One AES-GCM key per browser profile, generated on first use. extractable is
 * false on purpose: it is the whole reason this beats putting bytes in
 * localStorage, so do not set it true to make debugging easier.
 */
async function deviceKey(): Promise<CryptoKey> {
  const found = await idb<CryptoKey | undefined>("readonly", (s) => s.get(DEVICE_KEY));
  if (found) return found;

  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  await idb("readwrite", (s) => s.put(made, DEVICE_KEY));
  return made;
}

/* ---- the passphrase key, which exists only while it is being used ---- */

async function passKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ROUNDS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/* ---- seal and open ---- */

export async function seal(plain: string, passphrase?: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));

  if (passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await passKey(passphrase, salt);
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain));
    return { v: 1, by: "pass", iv: toB64(iv), salt: toB64(salt), data: toB64(data) };
  }

  const key = await deviceKey();
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain));
  return { v: 1, by: "device", iv: toB64(iv), data: toB64(data) };
}

export async function open(sealed: Sealed, passphrase?: string): Promise<string> {
  const iv = fromB64(sealed.iv);

  const key =
    sealed.by === "pass"
      ? await (async () => {
          if (!passphrase) throw new Error("locked");
          if (!sealed.salt) throw new Error("This secret is missing its salt and cannot be opened.");
          return passKey(passphrase, fromB64(sealed.salt));
        })()
      : await deviceKey();

  try {
    const out = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      fromB64(sealed.data) as BufferSource,
    );
    return dec.decode(out);
  } catch {
    // AES-GCM fails closed on a wrong key or a tampered payload, and cannot
    // tell us which. Both mean the same thing to the person at the keyboard.
    throw new Error(
      sealed.by === "pass" ? "That passphrase does not open it." : "This device cannot open it.",
    );
  }
}

/** Forget the device key. Everything sealed with it becomes unreadable. */
export async function forgetDevice(): Promise<void> {
  await idb("readwrite", (s) => s.delete(DEVICE_KEY));
}

/**
 * Keys are namespaced by Google account id. Not as a secret - it is not one -
 * but so two accounts on one browser never read each other's secrets, and
 * signing out of one cannot hand its key to the next.
 */
export function vaultKeyFor(sub: string | null, name: string): string {
  return `anno.vault.${sub ?? "guest"}.${name}`;
}
