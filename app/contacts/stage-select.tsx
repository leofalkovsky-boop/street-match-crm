"use client";

import { useTransition } from "react";
import { setContactStage } from "@/lib/actions";

const STAGES = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];

/** AgentLocator-style pipeline dropdown: changing it saves right away. */
export function StageSelect({ id, stage, name }: { id: string; stage: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`Stage for ${name}`}
      defaultValue={stage}
      disabled={pending}
      onChange={(e) => start(() => setContactStage(id, e.target.value))}
      className="w-full max-w-[11.5rem] cursor-pointer appearance-none rounded-full border border-[#ead9ad] bg-[#f6efdc] bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%237a5c1c%22 stroke-width=%222.5%22><path d=%22M6 9l6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_8px_center] bg-no-repeat py-1.5 pr-7 pl-3 text-[13px] font-semibold text-[#6f531a] disabled:opacity-60 dark:bg-[#1b2a44] dark:text-[#9cc3ee]"
    >
      {STAGES.map((s) => (
        <option key={s} value={s}>{s}</option>
      ))}
    </select>
  );
}
