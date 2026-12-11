"use client";

/** A select that submits its form as soon as it changes (sort order, rows per page). */
export function AutoSelect({ name, label, value, options }: { name: string; label: string; value: string; options: [string, string][] }) {
  return (
    <select
      name={name}
      aria-label={label}
      defaultValue={value}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className="rounded-md border border-[var(--line)] bg-card px-2 py-1.5 text-[13px] text-ink dark:border-line"
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>{l}</option>
      ))}
    </select>
  );
}
