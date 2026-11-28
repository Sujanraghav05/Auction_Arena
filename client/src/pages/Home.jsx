import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api.js";
import { LEAGUE } from "../config.js";
import { useAuctionSocket } from "../hooks/useAuctionSocket.js";
import PlayerCard from "../components/PlayerCard.jsx";
import BidStatus from "../components/BidStatus.jsx";
import SponsorStrip from "../components/SponsorStrip.jsx";

function Star() {
  return <span aria-hidden="true" className="text-kpl-gold">★</span>;
}

function Ball() {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute right-3 top-3 h-14 w-14 rotate-12 opacity-90 sm:h-20 sm:w-20">
      <defs>
        <radialGradient id="ball" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#f3ff8a" />
          <stop offset="60%" stopColor="#a7d12a" />
          <stop offset="100%" stopColor="#5f8a12" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#ball)" />
      <path d="M18 22 C40 40 40 62 18 80" fill="none" stroke="#fff" strokeWidth="2.5" strokeDasharray="5 4" />
      <path d="M82 22 C60 40 60 62 82 80" fill="none" stroke="#fff" strokeWidth="2.5" strokeDasharray="5 4" />
    </svg>
  );
}

export default function Home() {
  const [points, setPoints] = useState(null);
  const loadPoints = useCallback(() => {
    api.get("/api/teams/points").then(({ data }) => setPoints(data)).catch(() => {});
  }, []);
  const { state } = useAuctionSocket({ onPointsChanged: loadPoints });

  useEffect(loadPoints, [loadPoints]);

  const summary = points?.summary;
  const showPlayer = state?.player && state.status !== "idle";
  const tiles = [
    { to: "/auction", title: "Live Auction", text: "Watch every bid as it happens" },
    { to: "/points", title: "Points Table", text: "Points used and left for every team" },
    { to: "/players", title: "Players", text: "Browse the player pool and profiles" },
    { to: "/sponsors", title: "Sponsors", text: "The partners behind the league" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      {/* Poster header */}
      <section className="relative isolate overflow-hidden rounded-3xl border-2 border-kpl-gold/50 px-4 py-8 sm:px-8"
        style={{ background: "radial-gradient(500px 220px at 0% 0%, rgba(120,170,255,.55), transparent 65%), radial-gradient(500px 220px at 100% 0%, rgba(120,170,255,.4), transparent 65%), linear-gradient(#0b2a8f, #06124a)" }}>
        <Ball />
        <div className="grid items-center gap-5 md:grid-cols-[auto_1fr]">
          <img src={LEAGUE.logo} alt={LEAGUE.short} className="mx-auto h-28 w-auto drop-shadow-xl sm:h-40" />
          <div className="text-center md:text-left">
            <h1 className="font-poster text-2xl uppercase leading-tight text-white sm:text-4xl">{LEAGUE.name}</h1>
            <div className="ribbon-gold mt-3 inline-block px-12 py-1">
              <span className="font-poster text-3xl uppercase sm:text-4xl">{points?.season?.name || "Season"}</span>
            </div>
            <div className="ribbon-red mx-auto mt-3 flex max-w-md items-center justify-center gap-3 px-6 py-1 md:mx-0">
              <Star />
              <span className="font-poster text-2xl uppercase">{LEAGUE.tagline}</span>
              <Star />
            </div>
          </div>
        </div>
      </section>

      {/* Now on the block */}
      {showPlayer && (
        <section aria-label="Player on the block" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-poster text-2xl uppercase">
              <span className="gold-text">{state.status === "live" ? "Now on the block" : "Last player"}</span>
            </h2>
            <Link to="/auction" className="btn btn-gold">Open live auction</Link>
          </div>
          <PlayerCard player={state.player}>
            <BidStatus state={state} />
          </PlayerCard>
        </section>
      )}

      {/* Quick stats */}
      {summary && (
        <section aria-label="Auction progress" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ["Teams", points.teams.length],
            ["Players", summary.totalPlayers],
            ["Sold", summary.sold],
            ["Unsold", summary.unsold],
            ["Yet to come", summary.inPool + summary.live],
          ].map(([label, value]) => (
            <div key={label} className="panel px-4 py-3 text-center">
              <p className="gold-text font-poster text-4xl">{value}</p>
              <p className="text-xs uppercase tracking-widest text-white/60">{label}</p>
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <Link key={tile.to} to={tile.to} className="panel group px-5 py-4 transition hover:border-kpl-gold hover:bg-[#0a2278]">
            <p className="font-poster text-2xl uppercase text-kpl-gold">{tile.title}</p>
            <p className="mt-1 text-sm text-white/70">{tile.text}</p>
          </Link>
        ))}
      </section>

      <SponsorStrip />
    </div>
  );
}
