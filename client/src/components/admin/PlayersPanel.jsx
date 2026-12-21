import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../../api.js";
import { CATEGORIES } from "../../config.js";
import { fmt } from "../../lib/format.js";
import PlayerPhoto from "../PlayerPhoto.jsx";
import StatusBadge from "../StatusBadge.jsx";
import PlayerForm from "./PlayerForm.jsx";
import CsvImport from "./CsvImport.jsx";

export default function PlayersPanel({ seasonId, players, auctionLive, seasonActive, onStart, reload, notify }) {
  const [mode, setMode] = useState(null); // "add" | "import" | null
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");

  const counts = useMemo(() => {
    const by = (s) => players.filter((p) => p.status === s).length;
    return { total: players.length, pool: by("UNSOLD_POOL"), sold: by("SOLD"), unsold: by("UNSOLD") };
  }, [players]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return players.filter((p) =>
      (!term || p.name.toLowerCase().includes(term) || String(p.lotNumber ?? "").includes(term)) &&
      (!status || p.status === status) &&
      (!category || p.category === category));
  }, [players, search, status, category]);

  async function remove(player) {
    if (!window.confirm(`Delete ${player.name}? This removes them from the pool.`)) return;
    try {
      const { data } = await api.delete(`/api/players/${player.id}`);
      notify({
        type: "ok",
        text: `${player.name} was deleted${data.renumbered ? " and later lot numbers were adjusted" : ""}.`,
      });
      await reload();
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not delete the player") });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setMode(mode === "add" ? null : "add")} className={`btn ${mode === "add" ? "btn-ghost" : "btn-gold"}`}>+ Add one player</button>
        <button onClick={() => setMode(mode === "import" ? null : "import")} className={`btn ${mode === "import" ? "btn-ghost" : "btn-gold"}`}>Import from Google Form (CSV)</button>
      </div>

      {mode === "add" && (
        <div className="panel p-4">
          <PlayerForm
            submitLabel="Add player"
            onSubmit={async (payload) => {
              await api.post("/api/players", { ...payload, seasonId });
              notify({ type: "ok", text: `${payload.name} was added to the pool.` });
              await reload();
            }}
          />
        </div>
      )}
      {mode === "import" && (
        <div className="panel p-4">
          <CsvImport seasonId={seasonId} notify={notify} onDone={reload} />
        </div>
      )}

      <div className="panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-poster text-xl uppercase text-kpl-gold">Player pool</h3>
          <p className="text-sm text-white/60">{counts.total} players · {counts.pool} in pool · {counts.sold} sold · {counts.unsold} unsold</p>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <input aria-label="Search players" placeholder="Search by name or lot..." className="input !w-52" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Status" className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="UNSOLD_POOL">In pool</option>
            <option value="SOLD">Sold</option>
            <option value="UNSOLD">Unsold</option>
          </select>
          <select aria-label="Category" className="input !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>

        {players.length === 0 && <p className="text-white/60">No players in this season yet. Add one, or import the Google Form spreadsheet.</p>}
        <ul className="divide-y divide-white/10">
          {visible.map((player) => (
            <li key={player.id} className="py-2">
              {editingId === player.id ? (
                <PlayerForm
                  initial={player}
                  submitLabel="Save changes"
                  onCancel={() => setEditingId(null)}
                  onSubmit={async (payload) => {
                    await api.put(`/api/players/${player.id}`, payload);
                    setEditingId(null);
                    notify({ type: "ok", text: `${payload.name} was updated.` });
                    await reload();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <PlayerPhoto player={player} className="h-12 w-10 shrink-0 rounded" textClass="text-base" />
                  <div className="min-w-0 flex-1">
                    {/* Every player in the pool links to their profile page */}
                    {player.lotNumber != null && <span className="mr-2 text-sm text-white/60">Lot {player.lotNumber}</span>}
                    <Link to={`/players/${player.id}`} className="font-display text-lg font-semibold text-kpl-gold hover:underline">{player.name}</Link>
                    <p className="text-xs text-white/60">
                      {[player.category, player.proficiency].filter(Boolean).join(" · ")} · base {fmt(player.basePrice)}
                      {player.status === "SOLD" && player.team ? ` · ${player.team.name} for ${fmt(player.soldPrice)}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={player.status} />
                  <div className="flex gap-1.5">
                    {player.fixedForTeam && (
                      <span className="btn btn-ghost !cursor-default !py-1">Fixed captain/icon</span>
                    )}
                    {!player.fixedForTeam && player.status !== "SOLD" && player.status !== "IN_AUCTION" && (
                      <button
                        onClick={() => onStart(player.id)}
                        disabled={auctionLive || !seasonActive}
                        title={!seasonActive ? "Make this season active first" : auctionLive ? "End the current auction first" : "Put this player on the block"}
                        className="btn btn-green !py-1"
                      >
                        Start auction
                      </button>
                    )}
                    <button onClick={() => setEditingId(player.id)} className="btn btn-ghost !py-1">Edit</button>
                    <button onClick={() => remove(player)} disabled={player.status === "SOLD" || player.status === "IN_AUCTION"} className="btn btn-red !py-1">Delete</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        {players.length > 0 && visible.length === 0 && <p className="py-4 text-center text-white/60">No players match your filters.</p>}
      </div>
    </div>
  );
}
