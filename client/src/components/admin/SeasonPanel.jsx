import { useEffect, useState } from "react";
import api, { errorText } from "../../api.js";

export default function SeasonPanel({ seasons, seasonId, onSelect, auctionLive, socket, reload, notify }) {
  const [name, setName] = useState("");
  const [rename, setRename] = useState("");
  const selected = seasons.find((s) => s.id === seasonId);

  useEffect(() => {
    setRename(selected?.name || "");
  }, [selected?.id, selected?.name]);

  async function create(event) {
    event.preventDefault();
    try {
      const { data } = await api.post("/api/teams/seasons", { name });
      setName("");
      notify({ type: "ok", text: `${data.name} was created. Make it active to start its auction.` });
      await reload(data.id);
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not create the season") });
    }
  }

  async function activate(season) {
    try {
      await api.post(`/api/teams/seasons/${season.id}/activate`);
      notify({ type: "ok", text: `${season.name} is now the active season.` });
      await reload(season.id);
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not activate the season") });
    }
  }

  async function updateName(event) {
    event.preventDefault();
    try {
      const { data } = await api.patch(`/api/teams/seasons/${seasonId}`, { name: rename });
      notify({ type: "ok", text: `Season name changed to ${data.name}.` });
      await reload(seasonId);
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not rename the season") });
    }
  }

  async function addExistingPlayers() {
    try {
      const { data } = await api.post("/api/players/register-season", { seasonId });
      notify({ type: "ok", text: `${data.added} player${data.added === 1 ? "" : "s"} added to ${selected.name}.` });
      await reload(seasonId);
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not add players") });
    }
  }

  function reset() {
    const text = `Reset ${selected.name}? Every sale is undone, all players go back to the pool and every team gets its full points back.`;
    if (window.confirm(text) && window.confirm("This cannot be undone. Reset now?")) {
      socket?.emit("admin:resetSeason", { seasonId });
    }
  }

  return (
    <div className="space-y-5">
      <div className="panel p-4">
        <h3 className="mb-3 font-poster text-xl uppercase text-kpl-gold">Seasons</h3>
        <ul className="mb-4 divide-y divide-white/10">
          {seasons.map((season) => (
            <li key={season.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-semibold">
                {season.name} {season.isActive && <span className="ml-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs">active</span>}
              </span>
              <div className="flex gap-2">
                {season.id !== seasonId && <button onClick={() => onSelect(season.id)} className="btn btn-ghost !py-1">Manage</button>}
                {!season.isActive && <button onClick={() => activate(season)} disabled={auctionLive} className="btn btn-gold !py-1">Make active</button>}
              </div>
            </li>
          ))}
          {seasons.length === 0 && <li className="py-2 text-white/60">No seasons yet. Create the first one below.</li>}
        </ul>
        <form onSubmit={create} className="flex gap-2">
          <input required className="input" placeholder="e.g. KPL Season 4" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-gold whitespace-nowrap">Create season</button>
        </form>
      </div>

      {selected && (
        <div className="panel space-y-3 p-4">
          <h3 className="font-poster text-xl uppercase text-kpl-gold">{selected.name}</h3>
          <form onSubmit={updateName} className="flex flex-wrap gap-2">
            <input
              required
              className="input min-w-48 flex-1"
              aria-label="Season name"
              placeholder="Season name"
              value={rename}
              onChange={(event) => setRename(event.target.value)}
            />
            <button className="btn btn-gold whitespace-nowrap">Update season name</button>
          </form>
          <div className="flex flex-wrap gap-2">
            <button onClick={addExistingPlayers} className="btn btn-ghost">Add all existing players to this season</button>
            <button onClick={reset} disabled={auctionLive || !socket} className="btn btn-red">Reset this season's auction</button>
          </div>
          <p className="text-xs text-white/50">
            “Add all existing players” is for a new season: players from earlier seasons keep their auction-rate history.
            Reset is for starting this season's auction again from zero (for example after a practice run).
          </p>
        </div>
      )}
    </div>
  );
}
