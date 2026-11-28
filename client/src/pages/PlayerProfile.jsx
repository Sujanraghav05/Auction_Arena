import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api, { errorText } from "../api.js";
import { fmt, fmtPrice } from "../lib/format.js";
import { PRICE_UNIT } from "../config.js";
import PlayerCard from "../components/PlayerCard.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import SponsorStrip from "../components/SponsorStrip.jsx";

export default function PlayerProfile() {
  const { id } = useParams();
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setPlayer(null);
    setError("");
    api.get(`/api/players/${id}`)
      .then(({ data }) => active && setPlayer(data))
      .catch((requestError) => active && setError(errorText(requestError, "Could not load this player")));
    return () => {
      active = false;
    };
  }, [id]);

  if (error) return <p role="alert" className="mx-auto max-w-3xl p-6 text-red-300">{error}</p>;
  if (!player) return <p className="p-6 text-white/60">Loading...</p>;

  // Show this season's result on the card: the active season if the player is in it, otherwise the latest.
  const current = player.results.find((r) => r.season.isActive) || player.results[player.results.length - 1];
  const history = player.results.filter((r) => r.status === "SOLD" || r.status === "UNSOLD");
  const chartData = history
    .filter((r) => r.soldPrice)
    .map((r) => ({ season: r.season.name, price: r.soldPrice, team: r.team?.name || "" }));

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <Link to="/players" className="text-sm text-white/60 hover:text-kpl-gold">← All players</Link>

      <PlayerCard player={player}>
        {current?.status === "SOLD" && current.team && (
          <div className="rounded-xl border-2 border-emerald-400 bg-emerald-600/25 px-4 py-2 text-center">
            <p className="font-poster text-2xl text-emerald-300">SOLD</p>
            <p className="font-semibold">{current.team.name} <span className="text-white/60">for</span> {fmtPrice(current.soldPrice)}</p>
          </div>
        )}
        {current?.status === "UNSOLD" && (
          <div className="rounded-xl border-2 border-red-400 bg-red-600/25 px-4 py-2 text-center font-poster text-2xl text-red-300">UNSOLD</div>
        )}
        {current?.status === "IN_AUCTION" && (
          <div className="rounded-xl border-2 border-kpl-gold bg-kpl-gold/15 px-4 py-2 text-center">
            <p className="font-poster text-2xl text-kpl-gold">ON THE BLOCK NOW</p>
            <Link to="/auction" className="text-sm underline">Watch the live auction</Link>
          </div>
        )}
      </PlayerCard>

      <section className="panel p-5">
        <h2 className="mb-3 font-poster text-2xl uppercase"><span className="gold-text">Auction Rate History</span></h2>
        {history.length === 0 ? (
          <p className="text-white/60">This player has not been auctioned yet.</p>
        ) : (
          <>
            {chartData.length > 0 && (
              <div className="mb-5 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.12)" />
                    <XAxis dataKey="season" stroke="#cbd5e1" fontSize={12} />
                    <YAxis stroke="#cbd5e1" fontSize={12} />
                    <Tooltip
                      contentStyle={{ background: "#06124a", border: "1px solid #f6c33a", borderRadius: 8 }}
                      formatter={(value, _name, item) => [`${fmt(value)} ${PRICE_UNIT}`, item.payload.team]}
                    />
                    <Bar dataKey="price" fill="#f6c33a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-white/50">
                  <tr><th className="py-2">Season</th><th>Result</th><th>Team</th><th className="text-right">Sold for</th></tr>
                </thead>
                <tbody>
                  {history.map((r) => (
                    <tr key={r.id} className="border-t border-white/10">
                      <td className="py-2">{r.season.name}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td>{r.team?.name || "—"}</td>
                      <td className="text-right font-semibold">{r.soldPrice ? fmtPrice(r.soldPrice) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <SponsorStrip />
    </div>
  );
}
