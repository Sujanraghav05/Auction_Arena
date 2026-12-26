import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useAuctionSocket } from "../hooks/useAuctionSocket.js";
import { fmt, fmtPrice } from "../lib/format.js";
import PlayerCard from "../components/PlayerCard.jsx";
import BidStatus from "../components/BidStatus.jsx";
import LiveControls from "../components/LiveControls.jsx";
import SponsorStrip from "../components/SponsorStrip.jsx";

export default function AuctionRoom() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [points, setPoints] = useState(null);
  const [pool, setPool] = useState([]);
  const [custom, setCustom] = useState("");

  const loadPoints = useCallback(() => {
    api.get("/api/teams/points").then(({ data }) => setPoints(data)).catch(() => {});
  }, []);
  const { socket, state, connected, error, setError } = useAuctionSocket({ onPointsChanged: loadPoints });

  useEffect(loadPoints, [loadPoints]);

  const seasonId = points?.season?.id;
  const loadPool = useCallback(() => {
    if (!isAdmin || !seasonId) return;
    api.get(`/api/players?seasonId=${seasonId}`)
      .then(({ data }) => setPool(data.filter((p) => p.status === "UNSOLD_POOL" || p.status === "UNSOLD")))
      .catch(() => {});
  }, [isAdmin, seasonId]);
  useEffect(loadPool, [loadPool, state?.status, state?.playerId]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(timer);
  }, [error, setError]);

  const myTeam = user?.role === "TEAM" ? points?.teams.find((team) => team.id === user.teamId) : null;
  const live = state?.status === "live";
  const iAmLeading = live && myTeam && state.leadingTeamId === myTeam.id;
  const canBidNow = live && myTeam && myTeam.playersPending > 0;

  function bid(amount) {
    socket?.emit("bid:place", { amount: Number(amount) });
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-poster text-3xl uppercase"><span className="gold-text">Live Auction</span></h1>
        <span className={`inline-flex items-center gap-2 text-sm ${connected ? "text-emerald-300" : "text-amber-300"}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-emerald-400" : "animate-pulse bg-amber-400"}`} />
          {connected ? "Connected" : "Connecting... (the server may be waking up, wait up to a minute)"}
        </span>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-red-500/70 bg-red-900/50 px-4 py-2 text-red-100">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          {state?.player && state.status !== "idle" ? (
            <PlayerCard player={state.player}>
              <BidStatus state={state} />
            </PlayerCard>
          ) : (
            <div className="panel p-10 text-center">
              <p className="font-poster text-3xl text-white/80">No player on the block</p>
              <p className="mt-2 text-white/60">{state ? "The next player will appear here as soon as the admin starts the bidding." : "Connecting to the auction..."}</p>
            </div>
          )}

          {/* Team captain bidding */}
          {myTeam && (
            <div className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-lg font-semibold">Your team: <span className="text-kpl-gold">{myTeam.name}</span></p>
                <p className="text-sm text-white/70">
                  {fmt(myTeam.pointsLeft)} points left · {myTeam.playersPending} player{myTeam.playersPending === 1 ? "" : "s"} to buy · max bid {fmt(myTeam.maxBid)}
                </p>
              </div>
              {live ? (
                <>
                  <button onClick={() => bid(state.nextBid)} disabled={!canBidNow || state.nextBid > myTeam.maxBid} className="btn btn-gold w-full !py-4 text-lg">
                    {myTeam.playersPending === 0
                      ? "Your squad is complete"
                      : iAmLeading
                        ? state.nextBid > myTeam.maxBid ? "You have the highest bid" : `Raise your bid to ${fmtPrice(state.nextBid)}`
                        : `Bid ${fmtPrice(state.nextBid)}`}
                  </button>
                  {canBidNow && (
                    <form onSubmit={(event) => { event.preventDefault(); bid(custom); setCustom(""); }} className="flex gap-2">
                      <input type="number" min={state.nextBid} max={myTeam.maxBid} placeholder="Or type your own bid" className="input" value={custom} onChange={(e) => setCustom(e.target.value)} />
                      <button disabled={!custom} className="btn btn-ghost whitespace-nowrap">Bid this</button>
                    </form>
                  )}
                </>
              ) : (
                <p className="text-sm text-white/60">Bidding buttons appear when the admin starts a player.</p>
              )}
            </div>
          )}
          {!user && <p className="text-sm text-white/60">You are watching. <Link to="/login" className="text-kpl-gold underline">Log in</Link> as a team captain to bid.</p>}
          {user?.role === "VIEWER" && <p className="text-sm text-white/60">You are watching. Ask the admin to give your account team access if you are a captain.</p>}
        </div>

        <aside className="space-y-4">
          {isAdmin && <LiveControls socket={socket} state={state} teams={points?.teams} pool={pool} seasonId={seasonId} />}

          <div className="panel p-4">
            <h2 className="mb-2 font-poster text-xl uppercase text-kpl-gold">Bids</h2>
            {state?.bidHistory?.length ? (
              <ol className="max-h-64 space-y-1 overflow-y-auto text-sm">
                {[...state.bidHistory].reverse().map((entry, index) => (
                  <li key={entry.id} className={`flex justify-between rounded px-2 py-1 ${index === 0 ? "bg-kpl-gold/20 font-semibold" : "bg-white/5"}`}>
                    <span>{entry.teamName}</span><span>{fmt(entry.amount)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-white/50">No bids for this player yet.</p>
            )}
          </div>

          <div className="panel p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-poster text-xl uppercase text-kpl-gold">Teams</h2>
              <Link to="/points" className="text-xs text-white/60 underline">Full table</Link>
            </div>
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-white/50"><tr><th className="text-left">Team</th><th className="text-right">Left</th><th className="text-right">To buy</th></tr></thead>
              <tbody>
                {points?.teams.map((team) => (
                  <tr key={team.id} className={`border-t border-white/10 ${state?.leadingTeamId === team.id && live ? "text-kpl-gold" : ""}`}>
                    <td className="py-1">{team.name}</td>
                    <td className="text-right">{fmt(team.pointsLeft)}</td>
                    <td className="text-right">{team.playersPending}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </aside>
      </div>

      <SponsorStrip />
    </div>
  );
}
