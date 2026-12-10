"use client";

import { useState } from "react";
import { earthUrl, embedUrl, mapsUrl, streetViewUrl, type Place } from "@/lib/maps";

/** Google map of a home with a satellite toggle, plus Street View, Google Maps and Google Earth buttons. */
export function PropertyMap({ place, title, height = 260 }: { place: Place; title?: string; height?: number }) {
  const [view, setView] = useState<"map" | "satellite">("satellite");
  const tab = (v: "map" | "satellite", label: string) => (
    <button
      type="button"
      onClick={() => setView(v)}
      aria-pressed={view === v}
      className={`px-3 py-1 text-[13px] font-semibold ${view === v ? "bg-navy text-white" : "bg-card text-ink hover:bg-soft"}`}
    >
      {label}
    </button>
  );
  const link = "rounded-full border border-line px-3 py-1 text-[13px] font-semibold text-acc hover:border-gold hover:bg-acc2";
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="truncate text-[14px] font-semibold">{title ?? place.address}</span>
        <span className="flex overflow-hidden rounded-md border border-line">{tab("satellite", "Satellite")}{tab("map", "Map")}</span>
      </div>
      <iframe
        key={view}
        title={`${view === "map" ? "Map" : "Satellite view"} of ${place.address}`}
        src={embedUrl(place, view)}
        className="block w-full border-0"
        style={{ height }}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <div className="flex flex-wrap gap-2 px-3 py-2.5">
        <a className={link} href={streetViewUrl(place)} target="_blank" rel="noopener noreferrer">Street View</a>
        <a className={link} href={earthUrl(place)} target="_blank" rel="noopener noreferrer">Google Earth (3D)</a>
        <a className={link} href={mapsUrl(place)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
      </div>
    </div>
  );
}
