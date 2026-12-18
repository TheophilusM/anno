"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input } from "@/components/ui/primitives";
import { money } from "@/lib/format";
import type { AskAmounts, CurrencyRequest } from "@/lib/currency";

export function useCurrencyDialog() {
  const [request, setRequest] = useState<CurrencyRequest | null>(null);
  const answer = useRef<(amounts: Record<string, number> | null) => void>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const askAmounts = useCallback<AskAmounts>((next) => new Promise((resolve) => {
    answer.current?.(null);
    answer.current = resolve;
    setRequest(next);
  }), []);

  // A plan editor may already be in the browser's modal layer.
  useEffect(() => {
    const el = dialog.current;
    if (!el || !request) return;
    // Two series can ask for the same fields in consecutive dialogs.
    el.querySelector("form")?.reset();
    el.querySelectorAll("input[max]").forEach((input) => input.removeAttribute("max"));
    el.showModal();
  }, [request]);

  function finish(amounts: Record<string, number> | null) {
    dialog.current?.close();
    answer.current?.(amounts);
    answer.current = null;
    setRequest(null);
  }

  const currencyDialog = request && (
    <dialog ref={dialog} onCancel={() => finish(null)} aria-labelledby="currency-heading" data-modal-open
      className="m-auto max-h-[90dvh] w-[min(420px,92vw)] overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-black/50">
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const values: Record<string, number> = {};
        for (const { key } of request.fields) values[key] = Number(data.get(key));
        finish(values);
      }}>
        <h2 id="currency-heading" className="font-bold">Confirm amounts for {request.year}</h2>
        <p className="text-sm"><strong>{request.title}</strong>
          {request.from ? " uses " + request.from + "." : " has no currency code. Check each amount before confirming."}
          {" "}Enter the amounts in {request.to}. Anno does not convert currencies.
          {request.count && request.count > 1 ? ` These amounts apply to each of the ${request.count} repeats.` : ""}
        </p>
        {request.fields.map(({ key, label, amount }) => (
          <label key={key} className="block text-sm">
            <span className="mb-1 block">{label} ({request.to}) <span className="text-muted-foreground">/ {request.from ? money(amount, true, request.from) + " " + request.from : amount.toLocaleString()}</span></span>
            <Input name={key} defaultValue={request.from ? undefined : amount} type="number" inputMode="decimal" min="0" step="0.01" required
              onChange={(event) => {
                if (key.startsWith("expense")) {
                  const used = event.target.form?.elements.namedItem("used" + key.slice(7));
                  if (used instanceof HTMLInputElement) used.max = event.target.value;
                }
              }} />
          </label>
        ))}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => finish(null)}>{request.count ? "Decide later" : "Cancel"}</Button>
          <Button type="submit">Confirm {request.to}</Button>
        </div>
      </form>
    </dialog>
  );
  return { askAmounts, currencyDialog };
}
