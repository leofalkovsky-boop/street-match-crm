"use client";

export function PrintButton() {
  return (
    <button className="btn btn-pri mt-3" onClick={() => window.print()}>
      Print
    </button>
  );
}
