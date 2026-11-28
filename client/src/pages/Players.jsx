import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../api.js";
import { CATEGORIES } from "../config.js";
import { fmtPrice } from "../lib/format.js";
import PlayerPhoto from "../components/PlayerPhoto.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

export default function Players() {
  const [seasons, setSeasons] = useState([]);
  const [seasonId, setSeasonId] = useState("");
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    api.get("/api/teams/seasons")
      .then(({ data }) => {
        setSeasons(data);
        const chosen = data.find((season) => season.isActive) || data[0];
        if (chosen) setSeasonId(chosen.id);
        else setLoading(false);
      })
      .catch((requestError) => {
        setError(errorText(requestError, "Could not load seasons"));
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!seasonId) return;
    let active = true;
    setLoading(true);
    api.get(`/api/players?seasonId=${seasonId}`)
      .then(({ data }) => active && (setPlayers(data), setError("")))
      .catch((requestError) => active && setError(errorText(requestError, "Could not load players")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [seasonId]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return players.filter((p) =>
      (!term || p.name.toLowerCase().includes(term)) &&
      (!category || p.category === category) &&
      (!status || p.status === status)
    );
  }, [players, search, category, status]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-poster text-3xl uppercase"><span className="gold-text">Player Pool</span></h1>
        <div className="flex flex-wrap gap-2">
          {seasons.length > 1 && (
            <select aria-label="Season" className="input !w-auto" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
              {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
            </select>
          )}
          <input aria-label="Search players" placeholder="Search by name..." className="input !w-48" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Category" className="input !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Status" className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="UNSOLD_POOL">In pool</option>
            <option value="SOLD">Sold</option>
            <option value="UNSOLD">Unsold</option>
            <option value="IN_AUCTION">On the block</option>
          </select>
        </div>
      </div>

      {loading && <p className="text-white/60">Loading players...</p>}
      {error && <p role="alert" className="rounded-lg border border-red-500/60 bg-red-900/40 px-3 py-2 text-red-200">{error}</p>}
      {!loading && !error && seasons.length === 0 && <p className="text-white/60">No season has been created yet.</p>}
      {!loading && !error && seasons.length > 0 && (
        <p className="mb-3 text-sm text-white/60">Showing {visible.length} of {players.length} players</p>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((p) => (
          <Link key={p.id} to={`/players/${p.id}`} className="panel group overflow-hidden transition hover:border-kpl-gold">
            <PlayerPhoto player={p} className="aspect-[4/5] w-full" textClass="text-5xl" />
            <div className="space-y-1 p-3">
              <p className="truncate font-display text-lg font-semibold leading-tight">{p.name}</p>
              <p className="truncate text-sm text-white/70">{[p.category, p.proficiency].filter(Boolean).join(" · ")}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-sm font-semibold text-kpl-gold">{fmtPrice(p.basePrice)}</span>
                <StatusBadge status={p.status} />
              </div>
              {p.status === "SOLD" && p.team && (
                <p className="truncate text-xs text-emerald-300">{p.team.name} · {fmtPrice(p.soldPrice)}</p>
              )}
            </div>
          </Link>
        ))}
      </div>
      {!loading && !error && seasons.length > 0 && visible.length === 0 && (
        <p className="py-10 text-center text-white/60">
          {players.length === 0 ? "No players have been added to this season yet." : "No players match your filters."}
        </p>
      )}
    </div>
  );
}
