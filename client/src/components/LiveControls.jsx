import { useEffect, useState } from "react";
import { fmt, fmtPrice } from "../lib/format.js";

// Admin controls for the live auction: End Auction, bid on behalf of a team, undo, bid step,
// and picking the next player. Used on both the Live Auction page and the Admin page.
export default function LiveControls({ socket, state, teams = [], pool = [], seasonId }) {
  const live = state?.status === "live";
  const [teamId, setTeamId] = useState("");
  const [amount, setAmount] = useState("");
  const [saleTeamId, setSaleTeamId] = useState("");
  const [saleAmount, setSaleAmount] = useState("");
  const [nextPlayerId, setNextPlayerId] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [step, setStep] = useState(state?.bidStep ?? 100);
  const matchingLots = pool.filter(
    (player) => player.lotNumber != null && lotNumber.trim() !== "" && Number(player.lotNumber) === Number(lotNumber)
  );
  const playerForLot = matchingLots.length === 1 ? matchingLots[0] : null;

  // Suggest the lowest valid bid whenever the bidding changes.
  useEffect(() => {
    if (live) setAmount(String(state.nextBid));
  }, [live, state?.nextBid, state?.playerId]);
  useEffect(() => {
    if (live) {
      setSaleTeamId(state.leadingTeamId || "");
      setSaleAmount(String(state.currentBid || state.basePrice));
    }
  }, [live, state?.playerId, state?.leadingTeamId, state?.currentBid, state?.basePrice]);
  useEffect(() => {
    if (state?.bidStep) setStep(state.bidStep);
  }, [state?.bidStep]);
  useEffect(() => {
    if (!pool.some((p) => p.id === nextPlayerId)) setNextPlayerId(pool[0]?.id || "");
  }, [pool, nextPlayerId]);

  if (!socket) return null;

  function endAuction() {
    const question = state.leadingTeamId
      ? `Sell ${state.player.name} to ${state.leadingTeamName} for ${fmtPrice(state.currentBid)}?`
      : `Nobody has bid. End the auction and mark ${state.player.name} as UNSOLD?`;
    if (window.confirm(question)) socket.emit("admin:endAuction");
  }

  function placeBid(event) {
    event.preventDefault();
    if (!teamId) return;
    socket.emit("admin:bidFor", { teamId, amount: Number(amount) });
  }

  function recordFinalSale(event) {
    event.preventDefault();
    const team = teams.find((item) => item.id === saleTeamId);
    if (!team) return;
    if (window.confirm(`Record ${state.player.name} as sold to ${team.name} for ${fmtPrice(Number(saleAmount))}? This will finalize the auction.`)) {
      socket.emit("admin:manualSell", { teamId: saleTeamId, amount: Number(saleAmount) });
    }
  }

  function start(playerId) {
    if (playerId) {
      socket.emit("admin:startPlayer", { playerId, seasonId });
      setLotNumber("");
    }
  }

  function startByLot(event) {
    event.preventDefault();
    if (playerForLot) start(playerForLot.id);
  }

  function startRandom() {
    const fresh = pool.filter((p) => p.status === "UNSOLD_POOL");
    const source = fresh.length ? fresh : pool;
    if (source.length === 0) return;
    start(source[Math.floor(Math.random() * source.length)].id);
  }

  return (
    <div className="panel space-y-4 p-4">
      <h2 className="font-poster text-xl uppercase text-kpl-gold">Admin controls</h2>

      {live ? (
        <>
          <button onClick={endAuction} className="btn btn-red w-full !py-3 text-base">
            End Auction — {state.leadingTeamId ? `sell to ${state.leadingTeamName}` : "mark unsold"}
          </button>

          <form onSubmit={placeBid} className="space-y-2 rounded-lg border border-white/10 p-3">
            <p className="text-xs uppercase tracking-wider text-white/50">Place a bid for a team</p>
            <select required className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose team...</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id} disabled={team.playersPending === 0}>
                  {team.name} — {fmt(team.pointsLeft)} left, {team.playersPending} to buy
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input type="number" min="1" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Bid amount" />
              <button disabled={!teamId} className="btn btn-gold whitespace-nowrap">Place bid</button>
            </div>
            <button type="button" onClick={() => socket.emit("admin:undoBid")} disabled={!state.bidHistory?.length} className="btn btn-ghost w-full !py-1">
              Undo last bid
            </button>
          </form>

          <form onSubmit={recordFinalSale} className="space-y-2 rounded-lg border border-kpl-gold/40 p-3">
            <p className="text-xs uppercase tracking-wider text-kpl-gold">Manually record final sale</p>
            <select required aria-label="Team player was sold to" className="input" value={saleTeamId} onChange={(e) => setSaleTeamId(e.target.value)}>
              <option value="">Choose sold-to team...</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id} disabled={team.playersPending === 0}>
                  {team.name} — {fmt(team.pointsLeft)} left, {team.playersPending} to buy
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={state.basePrice}
                step="1"
                required
                className="input"
                value={saleAmount}
                onChange={(e) => setSaleAmount(e.target.value)}
                aria-label="Final sale bid"
              />
              <button disabled={!saleTeamId} className="btn btn-gold whitespace-nowrap">Record sale</button>
            </div>
            <p className="text-xs text-white/50">Use this to enter the final bid and sold-to team directly.</p>
          </form>
        </>
      ) : (
        <div className="space-y-2 rounded-lg border border-white/10 p-3">
          <p className="text-xs uppercase tracking-wider text-white/50">Start the next player ({pool.filter((p) => p.status === "UNSOLD_POOL").length} left in the pool)</p>
          <form onSubmit={startByLot} className="space-y-2">
            <label className="label" htmlFor="auction-lot-number">Start by lot number</label>
            <div className="flex gap-2">
              <input
                id="auction-lot-number"
                type="number"
                min="1"
                step="1"
                className="input"
                placeholder="Enter lot no."
                value={lotNumber}
                onChange={(event) => setLotNumber(event.target.value)}
              />
              <button type="submit" disabled={!playerForLot} className="btn btn-gold whitespace-nowrap">
                Start this lot
              </button>
            </div>
            {lotNumber && matchingLots.length === 0 && <p className="text-xs text-amber-200">No available player has lot number {lotNumber}.</p>}
            {matchingLots.length > 1 && <p className="text-xs text-red-200">Lot number {lotNumber} is assigned to multiple players. Choose by name below.</p>}
            {playerForLot && <p className="text-xs text-white/70">Selected: {playerForLot.name}</p>}
          </form>
          <select className="input" value={nextPlayerId} onChange={(e) => setNextPlayerId(e.target.value)} disabled={pool.length === 0}>
            {pool.length === 0 && <option value="">Pool is empty</option>}
            {pool.map((p) => <option key={p.id} value={p.id}>{p.lotNumber != null ? `${p.lotNumber} — ` : ""}{p.name} — {p.category}{p.status === "UNSOLD" ? " (unsold earlier)" : ""}</option>)}
          </select>
          <div className="flex gap-2">
            <button onClick={() => start(nextPlayerId)} disabled={!nextPlayerId} className="btn btn-gold flex-1">Start this player</button>
            <button onClick={startRandom} disabled={pool.length === 0} className="btn btn-ghost flex-1">Random player</button>
          </div>
        </div>
      )}

      <form
        onSubmit={(event) => { event.preventDefault(); socket.emit("admin:setBidStep", { step: Number(step) }); }}
        className="flex items-end gap-2"
      >
        <div className="flex-1">
          <label className="label" htmlFor="bid-step">Minimum raise per bid</label>
          <input id="bid-step" type="number" min="1" className="input" value={step} onChange={(e) => setStep(e.target.value)} />
        </div>
        <button className="btn btn-ghost">Save</button>
      </form>
    </div>
  );
}
