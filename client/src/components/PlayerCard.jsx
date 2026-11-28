import PlayerPhoto from "./PlayerPhoto.jsx";
import { fmt } from "../lib/format.js";
import { PRICE_UNIT } from "../config.js";

function Row({ label, value }) {
  return (
    <div className="poster-row">
      <span className="w-28 shrink-0 font-display text-lg font-semibold text-kpl-gold sm:w-36 sm:text-xl">{label}</span>
      <span className="font-display text-lg font-semibold text-kpl-gold">:</span>
      <span className="min-w-0 break-words font-display text-xl font-semibold text-white sm:text-2xl">{value || "—"}</span>
    </div>
  );
}

// The "PLAYER PROFILE" card from the poster: photo in a gold frame, name / proficiency /
// category rows and the base price banner. `children` is shown under the base price.
export default function PlayerCard({ player, children }) {
  return (
    <div className="panel overflow-hidden p-4 sm:p-6">
      <div className="grid gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
        <div className="frame-gold mx-auto w-full max-w-sm self-start">
          <PlayerPhoto player={player} className="aspect-[4/5] w-full" textClass="text-7xl" />
        </div>

        <div className="space-y-3">
          <div className="ribbon-gold px-6 py-2 text-center">
            <h2 className="font-poster text-2xl uppercase sm:text-3xl">Player Profile</h2>
          </div>
          <Row label="Name" value={player.name} />
          <Row label="Proficiency" value={player.proficiency} />
          <Row label="Category" value={player.category} />

          <div className="pt-2">
            <div className="ribbon-red mx-auto w-4/5 px-4 py-1 text-center">
              <span className="font-poster text-xl uppercase tracking-wide">Base Price</span>
            </div>
            <div className="ribbon-gold -mt-px mx-auto flex w-full items-baseline justify-center gap-2 px-6 py-2">
              <span className="font-poster text-5xl sm:text-6xl">{fmt(player.basePrice)}</span>
              <span className="font-display text-lg font-semibold uppercase">{PRICE_UNIT}</span>
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
