"use client";

/*
 * Module: GeminiCard
 * Purpose: connect a Gemini key, and say plainly how it is kept.
 * Author: Theophilus Muganhu
 * Implemented: 2026-12-16
 *
 * The key is verified before it is saved, because a key that silently does not
 * work turns every later failure into a guess about which part is broken.
 */

import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Loader2, Lock, Trash2 } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import { verifyKey } from "@/lib/gemini";
import { clearSecret, putSecret, rememberForSession, secretState } from "@/lib/vault";
import { cryptoAvailable } from "@/lib/crypto";
import { Button, Card, CardHead, Input, Label } from "@/components/ui/primitives";

export function GeminiCard() {
  const { account } = usePlan();
  const sub = account?.sub ?? null;

  const [state, setState] = useState(() => ({ present: false, locked: false }));
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [usePass, setUsePass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => setState(secretState(sub, "gemini")), [sub]);

  const supported = cryptoAvailable();

  async function connect() {
    const trimmed = key.trim();
    if (!trimmed) return;
    if (usePass && passphrase.length < 8) {
      setFailed("A passphrase needs at least eight characters to be worth having.");
      return;
    }

    setBusy(true);
    setFailed(null);
    setNote(null);
    try {
      await verifyKey(trimmed);
      await putSecret(sub, "gemini", trimmed, usePass ? passphrase : undefined);
      if (usePass) rememberForSession(sub, "gemini", passphrase);
      setKey("");
      setPassphrase("");
      setState(secretState(sub, "gemini"));
      window.dispatchEvent(new Event("anno-key"));
      setNote("Connected. The key is saved in this browser.");
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That key did not work.");
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    clearSecret(sub, "gemini");
    setState(secretState(sub, "gemini"));
    window.dispatchEvent(new Event("anno-key"));
    setNote("Removed from this device.");
  }

  return (
    <Card>
      <CardHead
        title="Gemini"
        subtitle="Your own key, your own quota"
        right={
          state.present ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
              <CheckCircle2 size={12} /> Connected
            </span>
          ) : undefined
        }
      />
      <div className="px-5 py-5">
        <p className="text-[13px] leading-[1.7] text-muted-foreground">
          Gemini can add plans and suggest edits. When you send a message, Google receives your conversation, any attached pictures and the titles, dates, kinds and IDs of up to 60 plans, including private plans. Your Google account may incur charges.
        </p>

        {!supported && (
          <p className="mt-4 rounded-lg bg-accent/10 px-3 py-2.5 text-[12.5px] leading-relaxed text-accent">
            This browser has no Web Crypto, so a key could only be stored in the clear. Anno
            will not do that. Use a current Chrome, Edge, Safari or Firefox.
          </p>
        )}

        {state.present ? (
          <>
            <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-primary/15 bg-muted px-3.5 py-3">
              {state.locked ? (
                <Lock size={15} className="shrink-0 text-primary" />
              ) : (
                <KeyRound size={15} className="shrink-0 text-primary" />
              )}
              <span className="text-[12.5px] leading-relaxed text-muted-foreground">
                {state.locked
                  ? "Sealed with your passphrase. Nothing on this machine can open it without you."
                  : "Sealed with a device key that this browser will use but will not hand over."}
              </span>
            </div>
            <Button variant="danger" className="mt-4" onClick={disconnect}>
              <Trash2 size={15} /> Remove the key
            </Button>
          </>
        ) : (
          <div className="mt-5 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="gm-key">API key</Label>
              <div className="relative">
                <Input
                  id="gm-key"
                  type={show ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={!supported || busy}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="AIza..."
                  className="pr-10 font-mono text-[12.5px]"
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  aria-label={show ? "Hide the key" : "Show the key"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground/75 hover:text-foreground/85"
                >
                  {show ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--info)] hover:underline"
              >
                Get one free in AI Studio
                <ExternalLink size={12} />
              </a>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                checked={usePass}
                onChange={(e) => setUsePass(e.target.checked)}
                disabled={!supported}
              />
              <span className="text-[12.5px] leading-relaxed text-muted-foreground">
                Seal it with a passphrase as well. You type it once a session, and without it
                the key cannot be opened even on this machine.
              </span>
            </label>

            {usePass && (
              <div className="space-y-1.5">
                <Label htmlFor="gm-pass">Passphrase</Label>
                <Input
                  id="gm-pass"
                  type="password"
                  autoComplete="off"
                  name="anno-passphrase"
                  data-1p-ignore
                  data-lpignore="true"
                  data-form-type="other"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="At least eight characters"
                />
                <p className="text-[12px] leading-relaxed text-muted-foreground/75">
                  There is no recovery. Forget it and the key has to be pasted again, which
                  is a minute of your time and the reason it is safe.
                </p>
              </div>
            )}

            <Button
              variant="primary"
              onClick={() => void connect()}
              disabled={!supported || busy || !key.trim()}
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              {busy ? "Checking the key" : "Connect"}
            </Button>
          </div>
        )}

        {note && <p className="mt-3 text-[12.5px] font-semibold text-success">{note}</p>}
        {failed && (
          <p className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] leading-relaxed text-destructive">
            {failed}
          </p>
        )}

        <p className="mt-5 border-t border-primary/5 pt-4 text-[12.5px] leading-[1.7] text-muted-foreground">
          Anno encrypts your key in this browser and sends it to Google to verify and use Gemini. It stays out of Drive and backups.
        </p>
      </div>
    </Card>
  );
}
