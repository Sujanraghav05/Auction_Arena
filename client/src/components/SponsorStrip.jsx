import { useEffect, useState } from "react";
import api, { assetUrl } from "../api.js";

// "OUR SPONSORS" row from the poster. The list comes from the Sponsors tab (admin-managed).
export default function SponsorStrip() {
  const [sponsors, setSponsors] = useState(null);

  useEffect(() => {
    let active = true;
    api.get("/api/sponsors")
      .then(({ data }) => active && setSponsors(Array.isArray(data) ? data : []))
      .catch(() => active && setSponsors([]));
    return () => {
      active = false;
    };
  }, []);

  if (!sponsors || sponsors.length === 0) return null;

  return (
    <section aria-label="Our sponsors" className="mt-10">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-kpl-gold/70" />
        <h2 className="rounded-full bg-[#0a1d6e] px-5 py-1.5 font-display text-sm font-bold uppercase tracking-widest text-white ring-1 ring-kpl-gold/60">
          Our Sponsors
        </h2>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-kpl-gold/70" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {sponsors.map((sponsor) => {
          const card = (
            <div className="flex h-24 items-center justify-center rounded-xl border-2 border-kpl-gold/60 bg-white p-2 shadow-lg">
              <img src={assetUrl(sponsor.logoUrl)} alt={sponsor.name} loading="lazy" className="max-h-full max-w-full object-contain" />
            </div>
          );
          return sponsor.websiteUrl ? (
            <a key={sponsor.id} href={sponsor.websiteUrl} target="_blank" rel="noreferrer noopener" title={sponsor.name}>{card}</a>
          ) : (
            <div key={sponsor.id} title={sponsor.name}>{card}</div>
          );
        })}
      </div>
    </section>
  );
}
