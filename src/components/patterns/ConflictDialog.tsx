"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/primitives";
import type { Conflict, ResolveConflict } from "@/lib/merge";

function describe(value: unknown): string {
  if (value === undefined) return "Removed";
  if (value === null || value === "") return "Empty";
  if (typeof value !== "object") return String(value);
  return Object.entries(value).filter(([key]) => !["id", "createdAt", "updatedAt"].includes(key))
    .map(([key, entry]) => key + " - " + describe(entry)).join("\n");
}

export function useConflictDialog() {
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<(side: "local" | "drive" | null) => void>(null);
  const resolveConflict = useCallback<ResolveConflict>((next) => new Promise(resolve => {
    answer.current = resolve;
    setConflict(next);
  }), []);

  useEffect(() => {
    if (conflict) dialog.current?.showModal();
  }, [conflict]);

  function finish(side: "local" | "drive" | null) {
    dialog.current?.close();
    answer.current?.(side);
    answer.current = null;
    setConflict(null);
  }

  const conflictDialog = conflict && (
    <dialog ref={dialog} onCancel={() => finish(null)} aria-labelledby="sync-heading" data-modal-open
      className="m-auto max-h-[90dvh] w-[min(460px,92vw)] space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-black/50">
      <h2 id="sync-heading" className="font-bold">Which change should Anno keep?</h2>
      <p className="break-words text-sm">Both copies changed <strong>{conflict.field}</strong> on {conflict.title}. Independent edits will be kept.</p>
      {(["local", "drive"] as const).map(side => (
        <div key={side} className="space-y-2 rounded-xl border border-border p-3">
          <p className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-sm">{describe(conflict[side])}</p>
          <Button variant="ghost" onClick={() => finish(side)}>{side === "local" ? "Keep this device's change" : "Keep Drive's change"}</Button>
        </div>
      ))}
      <Button variant="ghost" onClick={() => finish(null)}>Cancel and keep my draft</Button>
    </dialog>
  );
  return { resolveConflict, conflictDialog };
}
