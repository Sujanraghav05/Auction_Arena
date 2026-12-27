import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api, { errorText } from "../api.js";
import { useAuctionSocket } from "../hooks/useAuctionSocket.js";
import PlayerCard from "../components/PlayerCard.jsx";
import BidStatus from "../components/BidStatus.jsx";
import LiveControls from "../components/LiveControls.jsx";
import PlayersPanel from "../components/admin/PlayersPanel.jsx";
import TeamsPanel from "../components/admin/TeamsPanel.jsx";
import UsersPanel from "../components/admin/UsersPanel.jsx";
import SeasonPanel from "../components/admin/SeasonPanel.jsx";
import { fmt } from "../lib/format.js";

const TABS = [
  ["live", "Live auction"],
  ["players", "Player pool"],
  ["teams", "Teams"],
  ["users", "Users"],
  ["season", "Seasons"],
];

export default function Admin() {
  const [seasons, setSeasons] = useState([]);
  const [seasonId, setSeasonId] = useState("");
  const [points, setPoints] = useState(null);
  const [players, setPlayers] = useState([]);
  const [tab, setTab] = useState("live");
  const [notice, setNotice] = useState(null);
  const [ready, setReady] = useState(false);

  const notify = useCallback((message) => setNotice(message), []);

  const loadSeasonData = useCallback(async () => {
    if (!seasonId) {
      setPoints(null);
      setPlayers([]);
      return;
    }
    try {
      const [pointsResponse, playersResponse] = await Promise.all([
        api.get(`/api/teams/points?seasonId=${seasonId}`),
        api.get(`/api/players?seasonId=${seasonId}&includeFixed=1`),
      ]);
      setPoints(pointsResponse.data);
      setPlayers(playersResponse.data);
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not load this season") });
    }
  }, [seasonId, notify]);

  const { socket, state, connected, error: socketError, setError: clearSocketError } = useAuctionSocket({
    onPointsChanged: loadSeasonData,
    onAuctionReset: ({ resetCount }) => {
      notify({ type: "ok", text: `Season reset. ${resetCount} player${resetCount === 1 ? "" : "s"} went back to the pool.` });
      loadSeasonData();
    },
  });

  const loadSeasons = useCallback(async (preferId) => {
    try {
      const { data } = await api.get("/api/teams/seasons");
      setSeasons(data);
      setSeasonId((current) => preferId || (data.some((s) => s.id === current) ? current : (data.find((s) => s.isActive) || data[0])?.id || ""));
      return data;
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not load seasons") });
      return [];
    } finally {
      setReady(true);
    }
  }, [notify]);

  useEffect(() => { loadSeasons(); }, [loadSeasons]);
  useEffect(() => { loadSeasonData(); }, [loadSeasonData, state?.status, state?.playerId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.type === "error" ? 10000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!socketError) return;
    notify({ type: "error", text: socketError });
    clearSocketError("");
  }, [socketError, notify, clearSocketError]);

  const reload = useCallback(async (preferId) => {
    await loadSeasons(preferId);
    if (!preferId || preferId === seasonId) await loadSeasonData();
  }, [loadSeasons, loadSeasonData, seasonId]);

  const selected = seasons.find((s) => s.id === seasonId);
  const teams = points?.teams || [];
  const auctionLive = state?.status === "live";
  const pool = useMemo(
    () => players.filter((p) => !p.fixedForTeam && (p.status === "UNSOLD_POOL" || p.status === "UNSOLD")).sort((a, b) => (a.status === b.status ? 0 : a.status === "UNSOLD_POOL" ? -1 : 1)),
    [players]
  );

  function startAuction(playerId) {
    socket?.emit("admin:startPlayer", { playerId, seasonId });
    setTab("live");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-poster text-3xl uppercase"><span className="gold-text">Admin Panel</span></h1>
          <p className={`text-sm ${connected ? "text-emerald-300" : "text-amber-300"}`}>Auction server: {connected ? "connected" : "connecting..."}</p>
        </div>
        {seasons.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="text-sm text-white/60" htmlFor="season-select">Season</label>
            <select id="season-select" className="input !w-auto" value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
              {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isActive ? " (active)" : ""}</option>)}
            </select>
          </div>
        )}
      </div>

      {notice && (
        <div role={notice.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-2 ${notice.type === "error" ? "border-red-500/70 bg-red-900/50 text-red-100" : "border-emerald-500/60 bg-emerald-900/40 text-emerald-100"}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-lg leading-none opacity-70 hover:opacity-100">×</button>
        </div>
      )}

      {selected && !selected.isActive && (
        <p className="rounded-lg border border-amber-500/50 bg-amber-900/30 px-4 py-2 text-sm text-amber-100">
          {selected.name} is not the active season. Open the Seasons tab and press “Make active” before starting the auction.
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key} className={`btn ${tab === key ? "btn-gold" : "btn-ghost"}`}>{label}</button>
        ))}
      </div>

      {ready && seasons.length === 0 && tab !== "season" && (
        <p className="panel p-6 text-center text-white/70">Start by creating a season in the <button className="text-kpl-gold underline" onClick={() => setTab("season")}>Seasons</button> tab.</p>
      )}

      {tab === "live" && selected && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-3">
            {state?.player && state.status !== "idle" ? (
              <PlayerCard player={state.player}><BidStatus state={state} /></PlayerCard>
            ) : (
              <div className="panel p-8 text-center text-white/70">
                <p className="font-poster text-2xl">No player on the block</p>
                <p className="mt-1 text-sm">Pick the next player on the right, or start anyone from the Player pool tab.</p>
              </div>
            )}
            <p className="text-sm text-white/60">
              {points?.summary && `${points.summary.sold} sold · ${points.summary.unsold} unsold · ${points.summary.inPool} still in the pool.`}{" "}
              <Link to="/auction" className="text-kpl-gold underline">Open the public live page</Link>
            </p>
          </div>
          <div className="space-y-4">
            <LiveControls socket={socket} state={state} teams={teams} pool={pool} seasonId={seasonId} />
            <div className="panel p-4">
              <h3 className="mb-2 font-poster text-xl uppercase text-kpl-gold">Latest bids</h3>
              {state?.bidHistory?.length ? (
                <ol className="max-h-48 space-y-1 overflow-y-auto text-sm">
                  {[...state.bidHistory].reverse().map((entry, index) => (
                    <li key={entry.id} className={`flex justify-between rounded px-2 py-1 ${index === 0 ? "bg-kpl-gold/20 font-semibold" : "bg-white/5"}`}>
                      <span>{entry.teamName}</span><span>{fmt(entry.amount)}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-white/50">No bids yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === "players" && selected && (
        <PlayersPanel seasonId={seasonId} players={players} auctionLive={auctionLive} seasonActive={selected.isActive} onStart={startAuction} reload={loadSeasonData} notify={notify} />
      )}
      {tab === "teams" && selected && <TeamsPanel seasonId={seasonId} seasonName={selected.name} teams={teams} players={players} reload={loadSeasonData} notify={notify} />}
      {tab === "users" && <UsersPanel teams={teams} notify={notify} />}
      {tab === "season" && (
        <SeasonPanel seasons={seasons} seasonId={seasonId} onSelect={setSeasonId} auctionLive={auctionLive} socket={socket} reload={reload} notify={notify} />
      )}
    </div>
  );
}
