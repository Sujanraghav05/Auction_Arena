import { useState } from "react";
import api, { errorText } from "../../api.js";
import { fmt } from "../../lib/format.js";

function PlayerPicker({ label, searchLabel, placeholder, search, onSearch, value, onChange, players }) {
  const query = search.trim().toLowerCase();
  const matches = players.filter((player) =>
    player.id === value || player.name.toLowerCase().includes(query)
  );

  return (
    <div>
      <label className="label">{label}</label>
      <input
        type="search"
        className="input mb-2"
        aria-label={searchLabel}
        placeholder="Type to search players..."
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <select
        className="input h-auto min-h-0"
        size={5}
        value={value}
        onChange={onChange}
        aria-label={label}
      >
        <option value="">{placeholder}</option>
        {matches.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
        {matches.length === 0 && <option disabled>No players match your search</option>}
      </select>
    </div>
  );
}

function TeamForm({ initial, submitLabel, onSubmit, onCancel, players = [], assignedPlayerIds = [] }) {
  const [form, setForm] = useState({
    name: initial?.name || "",
    shortName: initial?.shortName || "",
    captainPlayerId: initial?.captainPlayerId || "",
    iconPlayerId: initial?.iconPlayerId || "",
    totalPoints: initial?.totalPoints ?? 50000,
    fixedPoints: initial?.fixedPoints ?? 20000,
    squadSize: initial?.squadSize ?? 11,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [captainSearch, setCaptainSearch] = useState("");
  const [iconSearch, setIconSearch] = useState("");
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const budget = Number(form.totalPoints) - Number(form.fixedPoints);
  const assignedIds = new Set(assignedPlayerIds);
  const poolPlayers = players.filter((p) =>
    p.status === "UNSOLD_POOL" &&
    (!assignedIds.has(p.id) || p.id === form.captainPlayerId || p.id === form.iconPlayerId) &&
    (!p.fixedForTeam || p.id === form.captainPlayerId || p.id === form.iconPlayerId)
  );

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSubmit({ ...form, captainName: players.find((p) => p.id === form.captainPlayerId)?.name || "", iconName: players.find((p) => p.id === form.iconPlayerId)?.name || "", totalPoints: Number(form.totalPoints), fixedPoints: Number(form.fixedPoints), squadSize: Number(form.squadSize) });
      if (!initial) setForm({ ...form, name: "", shortName: "", captainPlayerId: "", iconPlayerId: "" });
    } catch (requestError) {
      setError(errorText(requestError, "Could not save the team"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="lg:col-span-2"><label className="label">Team name</label><input required className="input" value={form.name} onChange={set("name")} /></div>
      <div><label className="label">Short name</label><input required maxLength={6} className="input" value={form.shortName} onChange={set("shortName")} /></div>
      <div />
      <PlayerPicker
        label="Captain (fixed, not auctioned)"
        searchLabel="Search captain players"
        placeholder="Select captain from player pool"
        search={captainSearch}
        onSearch={setCaptainSearch}
        value={form.captainPlayerId}
        onChange={set("captainPlayerId")}
        players={poolPlayers.filter((p) => p.id !== form.iconPlayerId)}
      />
      <PlayerPicker
        label="Icon player (fixed, not auctioned)"
        searchLabel="Search icon players"
        placeholder="Select icon from player pool"
        search={iconSearch}
        onSearch={setIconSearch}
        value={form.iconPlayerId}
        onChange={set("iconPlayerId")}
        players={poolPlayers.filter((p) => p.id !== form.captainPlayerId)}
      />
      {poolPlayers.length === 0 && (
        <p className="text-sm text-amber-300 lg:col-span-4">
          No players are available in this season's pool. Add or import players in the Player pool tab first.
        </p>
      )}
      <div><label className="label">Total points</label><input type="number" min="1" className="input" value={form.totalPoints} onChange={set("totalPoints")} /></div>
      <div><label className="label">Captain + icon cost</label><input type="number" min="0" className="input" value={form.fixedPoints} onChange={set("fixedPoints")} /></div>
      <div><label className="label">Squad size (with captain + icon)</label><input type="number" min="3" max="40" className="input" value={form.squadSize} onChange={set("squadSize")} /></div>
      <p className="self-end pb-2 text-sm text-white/70 lg:col-span-3">
        To spend in the auction: <b className="text-kpl-gold">{fmt(budget)}</b> points for <b className="text-kpl-gold">{Math.max(0, Number(form.squadSize) - 2)}</b> players
      </p>
      {error && <p role="alert" className="text-sm text-red-300 sm:col-span-2 lg:col-span-4">{error}</p>}
      <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
        <button disabled={busy} className="btn btn-gold">{busy ? "Saving..." : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-ghost">Cancel</button>}
      </div>
    </form>
  );
}

export default function TeamsPanel({ seasonId, teams, players = [], reload, notify }) {
  const [editingId, setEditingId] = useState(null);
  const assignedPlayerIds = (exceptTeamId) => teams
    .filter((team) => team.id !== exceptTeamId)
    .flatMap((team) => [team.captainPlayerId, team.iconPlayerId])
    .filter(Boolean);

  async function remove(team) {
    if (!window.confirm(`Delete ${team.name}?`)) return;
    try {
      await api.delete(`/api/teams/${team.id}`);
      notify({ type: "ok", text: `${team.name} was deleted.` });
      await reload();
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not delete the team") });
    }
  }

  return (
    <div className="space-y-5">
      <div className="panel p-4">
        <h3 className="mb-3 font-poster text-xl uppercase text-kpl-gold">Add a team</h3>
        <TeamForm
          submitLabel="Add team"
          players={players}
          assignedPlayerIds={assignedPlayerIds()}
          onSubmit={async (payload) => {
            await api.post("/api/teams", { ...payload, seasonId });
            notify({ type: "ok", text: `${payload.name} was added.` });
            await reload();
          }}
        />
      </div>

      <div className="panel p-4">
        <h3 className="mb-3 font-poster text-xl uppercase text-kpl-gold">Teams ({teams.length})</h3>
        {teams.length === 0 && <p className="text-white/60">No teams in this season yet.</p>}
        <ul className="divide-y divide-white/10">
          {teams.map((team) => (
            <li key={team.id} className="py-3">
              {editingId === team.id ? (
                <TeamForm
                  initial={team}
                  submitLabel="Save changes"
                  players={players}
                  assignedPlayerIds={assignedPlayerIds(team.id)}
                  onCancel={() => setEditingId(null)}
                  onSubmit={async (payload) => {
                    await api.put(`/api/teams/${team.id}`, payload);
                    setEditingId(null);
                    notify({ type: "ok", text: `${payload.name} was updated.` });
                    await reload();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-semibold">{team.name} <span className="text-sm text-white/50">({team.shortName})</span></p>
                    <p className="text-xs text-white/60">
                      Captain: {team.captainName || "—"} · Icon: {team.iconName || "—"} · {fmt(team.pointsLeft)} of {fmt(team.auctionBudget)} points left · bought {team.playersBought}/{team.auctionSlots}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => setEditingId(team.id)} className="btn btn-ghost !py-1">Edit</button>
                    <button onClick={() => remove(team)} disabled={team.playersBought > 0} className="btn btn-red !py-1">Delete</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
