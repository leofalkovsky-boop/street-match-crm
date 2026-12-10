"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";

export type HomePoint = { id: string; contactId: string; name: string; address: string; lat: number; lng: number; active: boolean; consent: boolean };

const STYLE = {
  version: 8 as const,
  glyphs: "https://fonts.openmaptiles.org/{fontstack}/{range}.pbf",
  sources: {
    base: {
      type: "raster" as const,
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  },
  // Muted so the navy and gold markers stand out.
  layers: [{ id: "base", type: "raster" as const, source: "base", paint: { "raster-saturation": -0.75, "raster-contrast": -0.1, "raster-brightness-min": 0.08 } }],
};

/** Every enrolled home on a real map. Clusters split apart as you zoom; click a home to open the contact. */
export function HomesMap({ homes }: { homes: HomePoint[] }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current || !homes.length) return;
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (cancelled || !el.current) return;
      // The map's helper runs from its own file (copied to /public on install), as bundlers can't load it.
      maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
      const lats = homes.map((h) => h.lat).sort((a, b) => a - b);
      const lngs = homes.map((h) => h.lng).sort((a, b) => a - b);
      // Frame the middle 90% so a single far-away home doesn't zoom the map out to the whole country.
      const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.round((xs.length - 1) * p)))];
      const m = new maplibregl.Map({
        container: el.current,
        style: STYLE,
        bounds: [
          [q(lngs, 0.05), q(lats, 0.05)],
          [q(lngs, 0.95), q(lats, 0.95)],
        ],
        fitBoundsOptions: { padding: 40 },
        attributionControl: { compact: true },
      });
      map = m;
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      m.on("load", () => {
        const map = m;
        map.addSource("homes", {
          type: "geojson",
          cluster: true,
          clusterRadius: 42,
          data: {
            type: "FeatureCollection",
            features: homes.map((h) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: [h.lng, h.lat] },
              properties: { contactId: h.contactId, name: h.name, address: h.address, active: h.active ? 1 : 0, consent: h.consent ? 1 : 0 },
            })),
          },
        });
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "homes",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#0B1B33",
            "circle-radius": ["step", ["get", "point_count"], 16, 10, 21, 50, 28],
            "circle-stroke-width": 3,
            "circle-stroke-color": "#C9A95C",
          },
        });
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "homes",
          filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Open Sans Bold"] },
          paint: { "text-color": "#ffffff" },
        });
        map.addLayer({
          id: "home",
          type: "circle",
          source: "homes",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": ["case", ["==", ["get", "active"], 1], "#C9A95C", "#9aa0ab"],
            "circle-radius": 7,
            "circle-stroke-width": 2,
            "circle-stroke-color": ["case", ["==", ["get", "consent"], 1], "#0b7a43", "#0B1B33"],
          },
        });
        map.on("click", "clusters", async (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const src = map.getSource("homes") as import("maplibre-gl").GeoJSONSource;
          const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
          map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
        });
        map.on("click", "home", (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const p = f.properties as { contactId: string; name: string; address: string; active: number };
          const box = document.createElement("div");
          const a = document.createElement("a");
          a.href = `/contacts/${p.contactId}`;
          a.textContent = p.name;
          a.style.cssText = "font-weight:600;color:#0B1B33;text-decoration:underline";
          const line = document.createElement("div");
          line.textContent = `${p.address}${p.active ? "" : " · paused"}`;
          line.style.cssText = "font-size:13px;color:#5c5544;margin-top:2px";
          box.append(a, line);
          new maplibregl.Popup({ offset: 10 }).setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]).setDOMContent(box).addTo(map);
        });
        for (const layer of ["clusters", "home"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }
      });
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [homes]);

  if (!homes.length) return null;
  return (
    <figure className="m-0">
      <div ref={el} className="h-[420px] w-full overflow-hidden rounded-2xl border border-line" role="img" aria-label={`Map of ${homes.length} enrolled homes`} />
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mut">
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-navy bg-gold align-[-1px]" />Alerts on</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-navy bg-[#9aa0ab] align-[-1px]" />Paused</span>
        <span><span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-[#0b7a43] bg-gold align-[-1px]" />Consent on file</span>
        <span>Navy circles are groups: click to zoom in.</span>
      </figcaption>
    </figure>
  );
}
