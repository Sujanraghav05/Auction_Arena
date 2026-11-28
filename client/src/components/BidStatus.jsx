import { fmt, fmtPrice } from "../lib/format.js";
import { PRICE_UNIT } from "../config.js";

// Current bid / sold / unsold banner for the player on the block.
export default function BidStatus({ state }) {
  if (!state?.player) return null;

  if (state.status === "sold") {
    return (
      <div className="rounded-xl border-2 border-emerald-400 bg-emerald-600/25 px-4 py-3 text-center">
        <p className="font-poster text-3xl text-emerald-300">SOLD!</p>
        <p className="mt-1 text-lg font-semibold">
          {state.leadingTeamName} <span className="text-white/60">for</span> {fmtPrice(state.currentBid)}
        </p>
      </div>
    );
  }
  if (state.status === "unsold") {
    return (
      <div className="rounded-xl border-2 border-red-400 bg-red-600/25 px-4 py-3 text-center">
        <p className="font-poster text-3xl text-red-300">UNSOLD</p>
        <p className="mt-1 text-sm text-white/70">No team bid for this player.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-kpl-gold bg-[#06124a] px-4 py-3 text-center shadow-inner">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/60">
        {state.leadingTeamId ? "Current bid" : "Waiting for the first bid"}
      </p>
      <p className="gold-text font-poster text-5xl">
        {fmt(state.currentBid)} <span className="text-2xl">{PRICE_UNIT}</span>
      </p>
      <p className="mt-1 text-lg font-semibold">
        {state.leadingTeamName ? <>Leading: <span className="text-kpl-gold">{state.leadingTeamName}</span></> : "No bids yet"}
      </p>
    </div>
  );
}
