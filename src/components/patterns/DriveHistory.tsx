"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { usePlan } from "@/lib/plan-store";
import type { DriveRevision } from "@/lib/drive";
import { Select } from "@/components/ui/Select";
import { Button, Card, CardHead } from "@/components/ui/primitives";

export function DriveHistory({ busy, review }: {
  busy: boolean;
  review: (text: string, date: string) => void;
}) {
  const { year, listVersions, readVersion } = usePlan();
  const [rows, setRows] = useState<DriveRevision[] | null>(null);
  const [selected, setSelected] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const choice = rows?.find((r) => r.id === selected);
  const stamp = (row: DriveRevision) => new Date(row.modifiedTime).toLocaleString();

  async function open(row?: DriveRevision) {
    setWaiting(true);
    setError("");
    try {
      if (!row) {
        const versions = await listVersions();
        setRows(versions);
        setSelected(versions[0]?.id ?? "");
      } else {
        const text = await readVersion(row);
        setRows((old) => old?.map((r) => r.id === row.id ? { ...r, keepForever: true } : r) ?? null);
        review(text, stamp(row));
      }
    } catch (e) {
      setError(e instanceof SyntaxError ? "This version is not a valid year file." :
        e instanceof Error ? e.message : "Could not open Drive history. Try again.");
    } finally {
      setWaiting(false);
    }
  }

  return (
    <Card>
      <CardHead title="Version history" subtitle={`Earlier copies of ${year} still available in Google Drive`} />
      <div className="space-y-3 px-5 py-4 text-sm" data-modal-open={rows || waiting ? true : undefined}>
        {rows === null ? (
          <Button disabled={busy || waiting} onClick={() => void open()}>
            <History size={15} /> {waiting ? "Checking Drive..." : "View versions"}
          </Button>
        ) : (
          <>
            {!rows.length && <p>Drive has no earlier versions of this year.</p>}
            {choice && (
              <>
                <Select aria-label="Earlier version" value={selected} onChange={setSelected} disabled={busy || waiting}
                  options={rows.map((r) => ({ value: r.id, label: stamp(r), hint: r.keepForever ? "Kept" : undefined }))} />
                <p className="text-muted-foreground">{choice.keepForever
                  ? "Drive already keeps this version. Preview it before replacing the year."
                  : "To preview this version, Drive must keep it until you delete it. It counts towards your storage even if you cancel. Drive allows 200 kept versions per file."}</p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={waiting} onClick={() => { setRows(null); setError(""); }}>Close</Button>
              {choice && <Button disabled={busy || waiting} onClick={() => void open(choice)}>
                {waiting ? "Loading..." : choice.keepForever ? "Preview version" : "Keep and preview"}
              </Button>}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Card>
  );
}
