import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../api.js";
import { fmt } from "../lib/format.js";
import { useAuctionSocket } from "../hooks/useAuctionSocket.js";

const SORTS = {
  name: { label: "Team name", fn: (a, b) => a.name.localeCompare(b.name) },
  bought: { label: "Most players bought", fn: (a, b) => b.playersBought - a.playersBought || a.name.localeCompare(b.name) },
  left: { label: "Most points left", fn: (a, b) => b.pointsLeft - a.pointsLeft || a.name.localeCompare(b.name) },
  pending: { label: "Most players pending", fn: (a, b) => b.playersPending - a.playersPending || a.name.localeCompare(b.name) },
};

function Bar({ used, total }) {
  const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-white/15" title={`${percent}% used`}>
      <div className="h-full rounded-full bg-kpl-gold" style={{ width: `${percent}%` }} />
    </div>
  );
}

export default function PointsTable() {
  const [seasons, setSeasons] = useState([]);
  const [seasonId, setSeasonId] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState("name");
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    api.get(`/api/teams/points${seasonId ? `?seasonId=${seasonId}` : ""}`)
      .then(({ data: result }) => {
        setData(result);
        setError("");
      })
      .catch((requestError) => setError(errorText(requestError, "Could not load the points table")));
  }, [seasonId]);

  // Refreshes by itself the moment any player is sold.
  const { connected } = useAuctionSocket({ onPointsChanged: load });

  useEffect(() => {
    api.get("/api/teams/seasons").then(({ data: list }) => setSeasons(list)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const teams = useMemo(() => [...(data?.teams || [])].sort(SORTS[sort].fn), [data, sort]);
  const mostBought = Math.max(0, ...teams.map((t) => t.playersBought));
  const totals = teams.reduce(
    (sum, t) => ({
      total: sum.total + t.totalPoints,
      fixed: sum.fixed + t.fixedPoints,
      budget: sum.budget + t.auctionBudget,
      used: sum.used + t.pointsUsed,
      left: sum.left + t.pointsLeft,
      bought: sum.bought + t.playersBought,
      pending: sum.pending + t.playersPending,
    }),
    { total: 0, fixed: 0, budget: 0, used: 0, left: 0, bought: 0, pending: 0 }
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-poster text-3xl uppercase"><span className="gold-text">Points Table</span></h1>
          <p className="mt-1 text-sm text-white/60">
            {data?.season?.name || "—"} · each team has {fmt(teams[0]?.totalPoints ?? 50000)} points; the captain and icon player are fixed ({fmt(teams[0]?.fixedPoints ?? 20000)} together), the rest is spent in the auction.
            <span className={`ml-2 inline-flex items-center gap-1 ${connected ? "text-emerald-300" : "text-amber-300"}`}>
              <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400" : "bg-amber-400"}`} />{connected ? "Live" : "Connecting"}
            </span>
          </p>
        </div>
        <div className="flex gap-2">
          {seasons.length > 1 && (
            <select aria-label="Season" className="input !w-auto" value={seasonId || data?.season?.id || ""} onChange={(e) => setSeasonId(e.target.value)}>
              {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <select aria-label="Sort teams" className="input !w-auto" value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([key, { label }]) => <option key={key} value={key}>Sort: {label}</option>)}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/60 bg-red-900/40 px-3 py-2 text-red-200">{error}</p>}
      {!data && !error && <p className="text-white/60">Loading...</p>}
      {data && !data.season && <p className="text-white/60">No season has been created yet.</p>}
      {data?.season && teams.length === 0 && <p className="text-white/60">No teams have been added to this season yet.</p>}

      {data?.summary && teams.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Players sold", data.summary.sold], ["Unsold", data.summary.unsold], ["Yet to be auctioned", data.summary.inPool + data.summary.live], ["Points spent", fmt(totals.used)]].map(([label, value]) => (
            <div key={label} className="panel px-4 py-2 text-center">
              <p className="gold-text font-poster text-3xl">{value}</p>
              <p className="text-xs uppercase tracking-widest text-white/60">{label}</p>
            </div>
          ))}
        </div>
      )}

      {teams.length > 0 && (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-[#0b2a8f]/70 text-xs uppercase tracking-wider text-kpl-gold">
              <tr>
                <th className="px-3 py-3">Team</th>
                <th className="px-3 py-3">Captain</th>
                <th className="px-3 py-3">Icon</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-3 py-3 text-right">Captain + Icon</th>
                <th className="px-3 py-3 text-right">To spend</th>
                <th className="px-3 py-3 text-right">Used</th>
                <th className="px-3 py-3 text-right">Left</th>
                <th className="px-3 py-3 text-center">Bought</th>
                <th className="px-3 py-3 text-center">Pending</th>
                <th className="px-3 py-3 text-center">Squad</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((team) => {
                const open = openId === team.id;
                return (
                  <Fragment key={team.id}>
                    <tr
                      onClick={() => setOpenId(open ? null : team.id)}
                      className="cursor-pointer border-t border-white/10 transition hover:bg-white/5"
                      aria-expanded={open}
                    >
                      <td className="px-3 py-3">
                        <button type="button" className="text-left" onClick={(e) => { e.stopPropagation(); setOpenId(open ? null : team.id); }}>
                          <span className="font-display text-lg font-semibold">{team.name}</span>
                          <span className="ml-2 text-xs text-white/50">{open ? "▲" : "▼"}</span>
                        </button>
                        {mostBought > 0 && team.playersBought === mostBought && (
                          <span className="ml-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase">Most players</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-white/80">{team.captainName || "—"}</td>
                      <td className="px-3 py-3 text-white/80">{team.iconName || "—"}</td>
                      <td className="px-3 py-3 text-right">{fmt(team.totalPoints)}</td>
                      <td className="px-3 py-3 text-right text-white/70">− {fmt(team.fixedPoints)}</td>
                      <td className="px-3 py-3 text-right">{fmt(team.auctionBudget)}</td>
                      <td className="px-3 py-3 text-right">
                        <span className="font-semibold text-amber-300">{fmt(team.pointsUsed)}</span>
                        <div className="flex justify-end"><Bar used={team.pointsUsed} total={team.auctionBudget} /></div>
                      </td>
                      <td className="px-3 py-3 text-right font-poster text-xl text-emerald-300">{fmt(team.pointsLeft)}</td>
                      <td className="px-3 py-3 text-center font-semibold">{team.playersBought} <span className="text-white/50">/ {team.auctionSlots}</span></td>
                      <td className="px-3 py-3 text-center">
                        {team.playersPending > 0
                          ? <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 font-semibold text-amber-300">{team.playersPending} to buy</span>
                          : <span className="rounded-full bg-emerald-600/30 px-2.5 py-0.5 font-semibold text-emerald-300">Complete</span>}
                      </td>
                      <td className="px-3 py-3 text-center text-white/80">{team.squadCount} / {team.squadSize}</td>
                    </tr>
                    {open && (
                      <tr className="bg-black/20">
                        <td colSpan={11} className="px-4 py-3">
                          <p className="mb-2 text-xs uppercase tracking-wider text-white/50">
                            Squad: captain and icon (fixed) + {team.playersBought} bought. Can bid up to {fmt(team.maxBid)} points right now.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {team.captainName && <span className="rounded-lg border border-kpl-gold/60 px-3 py-1 text-sm">★ {team.captainName} <span className="text-white/50">(Captain)</span></span>}
                            {team.iconName && <span className="rounded-lg border border-kpl-gold/60 px-3 py-1 text-sm">★ {team.iconName} <span className="text-white/50">(Icon)</span></span>}
                            {team.players.map((player) => (
                              <Link key={player.id} to={`/players/${player.id}`} className="rounded-lg border border-white/20 bg-white/5 px-3 py-1 text-sm hover:border-kpl-gold">
                                {player.name} <span className="text-kpl-gold">{fmt(player.soldPrice)}</span>
                              </Link>
                            ))}
                            {team.players.length === 0 && <span className="text-sm text-white/50">No auction players bought yet.</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-kpl-gold/50 bg-[#0b2a8f]/40 font-semibold">
              <tr>
                <td className="px-3 py-3" colSpan={3}>All teams</td>
                <td className="px-3 py-3 text-right">{fmt(totals.total)}</td>
                <td className="px-3 py-3 text-right">− {fmt(totals.fixed)}</td>
                <td className="px-3 py-3 text-right">{fmt(totals.budget)}</td>
                <td className="px-3 py-3 text-right text-amber-300">{fmt(totals.used)}</td>
                <td className="px-3 py-3 text-right text-emerald-300">{fmt(totals.left)}</td>
                <td className="px-3 py-3 text-center">{totals.bought}</td>
                <td className="px-3 py-3 text-center">{totals.pending}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-white/40">Tap a team to see its squad. This table updates by itself after every sale.</p>
    </div>
  );
}
