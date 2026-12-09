type Pt = { lat: number; lng: number };

/** A simple, dependency-free map: dots for contacts, a diamond for the listing, and the radius circle. */
export function MatchMap({
  listing,
  radius,
  contacts,
}: {
  listing: Pt & { address: string };
  radius: number;
  contacts: (Pt & { id: string; name: string; near: boolean })[];
}) {
  if (listing.lat == null || listing.lng == null) {
    return <p className="rounded-2xl bg-soft p-6 text-mut">This listing has no map location yet.</p>;
  }
  const W = 640;
  const H = 420;
  const k = Math.cos((listing.lat * Math.PI) / 180);
  // Frame the radius circle with some margin; 1 degree of latitude ≈ 69 miles.
  const spanLat = ((radius * 2.6) / 69);
  const scale = H / spanLat;
  const X = (p: Pt) => W / 2 + (p.lng - listing.lng) * k * scale;
  const Y = (p: Pt) => H / 2 - (p.lat - listing.lat) * scale;
  const r = (radius / 69) * scale;
  const inView = contacts.filter((c) => X(c) > -10 && X(c) < W + 10 && Y(c) > -10 && Y(c) < H + 10);

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full rounded-2xl bg-soft" role="img" aria-label={`Map of contacts within ${radius} miles of ${listing.address}`}>
        {Array.from({ length: 7 }, (_, i) => (
          <g key={i} stroke="var(--line)">
            <line x1={0} x2={W} y1={(H * (i + 1)) / 8} y2={(H * (i + 1)) / 8} />
            <line y1={0} y2={H} x1={(W * (i + 1)) / 8} x2={(W * (i + 1)) / 8} />
          </g>
        ))}
        <circle cx={W / 2} cy={H / 2} r={r} fill="var(--acc)" fillOpacity={0.08} stroke="var(--acc)" strokeDasharray="5 4" />
        {inView.map((c) => (
          <circle key={c.id} cx={X(c)} cy={Y(c)} r={c.near ? 6 : 4} fill={c.near ? "var(--acc)" : "var(--mut)"} fillOpacity={c.near ? 1 : 0.45} stroke="var(--bg)" strokeWidth={1.5}>
            <title>{c.name}</title>
          </circle>
        ))}
        <rect x={W / 2 - 7} y={H / 2 - 7} width={14} height={14} rx={3} fill="var(--ink)" transform={`rotate(45 ${W / 2} ${H / 2})`}>
          <title>{listing.address}</title>
        </rect>
        <text x={W / 2 + 14} y={H / 2 - 12} fontSize={13} fontWeight={600} fill="var(--ink)" paintOrder="stroke" stroke="var(--soft)" strokeWidth={4}>
          {listing.address}
        </text>
      </svg>
      <figcaption className="mt-2 text-sm text-mut">◆ listing · ● contact (blue = within {radius} mi). North is up.</figcaption>
    </figure>
  );
}
