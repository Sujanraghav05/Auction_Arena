import { useId, useState } from "react";
import api, { errorText } from "../../api.js";
import { fmt } from "../../lib/format.js";

function PlayerPicker({ label, placeholder, value, onChange, players }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = players.find((player) => player.id === value);
  const matches = players.filter((player) => player.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label className="label">{label}</label>
      <button
        type="button"
        className="input flex items-center justify-between gap-2 text-left"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setQuery("");
          setOpen((current) => !current);
        }}
      >
        <span className={selected ? "text-white" : "text-white/50"}>{selected?.name || placeholder}</span>
        <span aria-hidden="true" className="text-white/60">▾</span>
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-white/20 bg-[#050f3f] p-2 shadow-xl">
          <input
            type="search"
            autoFocus
            autoComplete="off"
            className="input mb-2"
            aria-label={`Search ${label.toLowerCase()}`}
            aria-controls={listId}
            placeholder="Type to search..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
          />
          <ul id={listId} role="listbox" className="max-h-40 overflow-y-auto">
            {matches.map((player) => (
              <li key={player.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={player.id === value}
                  className="w-full rounded px-3 py-2 text-left text-sm text-white hover:bg-kpl-gold/20"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(player.id);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  {player.name}
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="px-3 py-2 text-sm text-white/60">No matching players</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function exportTeamList(teams, seasonName) {
  const headers = [
    "Season",
    "Team",
    "Short Name",
    "Role",
    "Player",
    "Auction Price",
    "Auction Budget",
    "Points Used",
    "Points Left",
    "Auction Players Bought",
    "Auction Slots",
  ];
  const rows = teams.flatMap((team) => {
    const roster = [
      { role: "Captain", player: team.captainName },
      { role: "Icon", player: team.iconName },
      ...(team.players || []).map((player) => ({
        role: "Auction Player",
        player: player.name,
        price: player.soldPrice,
      })),
    ].filter((member) => member.player);
    const members = roster.length > 0 ? roster : [{ role: "", player: "" }];

    return members.map((member) => [
      seasonName,
      team.name,
      team.shortName,
      member.role,
      member.player,
      member.price ?? "",
      team.auctionBudget,
      team.pointsUsed,
      team.pointsLeft,
      team.playersBought,
      team.auctionSlots,
    ]);
  });
  const escapeCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n")}`;
  const fileName = `${String(seasonName || "season").replace(/[^\w-]+/g, "-")}-team-list.csv`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function TeamForm({ initial, submitLabel, onSubmit, onCancel, players = [], assignedPlayerIds = [] }) {
  const [form, setForm] = useState({
    name: initial?.name || "",
    shortName: initial?.shortName || "",
    captainPlayerId: initial?.captainPlayerId || "",
    iconPlayerId: initial?.iconPlayerId || "",
    totalPoints: initial?.totalPoints ?? 50000,
    fixedPoints: initial?.fixedPoints ?? 20000,
    squadSize: initial?.squadSize ?? 13,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
        placeholder="Select captain from player pool"
        value={form.captainPlayerId}
        onChange={(value) => setForm({ ...form, captainPlayerId: value })}
        players={poolPlayers.filter((p) => p.id !== form.iconPlayerId)}
      />
      <PlayerPicker
        label="Icon player (fixed, not auctioned)"
        placeholder="Select icon from player pool"
        value={form.iconPlayerId}
        onChange={(value) => setForm({ ...form, iconPlayerId: value })}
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

export default function TeamsPanel({ seasonId, seasonName, teams, players = [], reload, notify }) {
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-poster text-xl uppercase text-kpl-gold">Teams ({teams.length})</h3>
          <button
            type="button"
            disabled={teams.length === 0}
            onClick={() => exportTeamList(teams, seasonName)}
            className="btn btn-ghost"
          >
            Export team list (CSV)
          </button>
        </div>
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
