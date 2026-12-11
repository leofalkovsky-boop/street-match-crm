"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * A form that tells you when saving fails. The usual cause is a page left open across an update
 * (its save buttons point at the old version), so it offers a reload instead of failing silently.
 */
export function SafeForm({ action, children, className, okText = "Saved" }: { action: (fd: FormData) => Promise<void>; children: ReactNode; className?: string; okText?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<"idle" | "saving" | "ok" | "error">("idle");
  return (
    <form
      ref={ref}
      className={className}
      action={async (fd) => {
        setState("saving");
        try {
          await action(fd);
          ref.current?.reset();
          setState("ok");
          // Close the "Add a task" panel so the new item (listed just above it) is in view.
          const d = ref.current?.closest("details");
          if (d) {
            d.open = false;
            d.scrollIntoView({ block: "end", behavior: "smooth" });
          }
          setTimeout(() => setState((s) => (s === "ok" ? "idle" : s)), 2500);
        } catch {
          setState("error");
        }
      }}
    >
      {children}
      <p role="status" aria-live="polite" className="text-sm">
        {state === "saving" ? <span className="text-mut">Saving…</span> : null}
        {state === "ok" ? <span className="text-ok">✓ {okText}</span> : null}
        {state === "error" ? (
          <span className="text-bad">
            Couldn&apos;t save. The CRM was just updated, so this page is out of date.{" "}
            <button type="button" className="underline" onClick={() => location.reload()}>Reload</button> and try again.
          </span>
        ) : null}
      </p>
    </form>
  );
}
