"use client";

import { useTransition } from "react";
import { moveDeal } from "@/lib/actions";
import { DEAL_STAGES, type DealStage } from "@/lib/types";

export function StageSelect({ id, stage, label }: { id: string; stage: DealStage; label: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={label}
      className="field !min-h-9 !py-1 text-sm"
      defaultValue={stage}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as DealStage;
        start(() => moveDeal(id, next));
      }}
    >
      {[...DEAL_STAGES, "Lost"].map((s) => <option key={s}>{s}</option>)}
    </select>
  );
}
