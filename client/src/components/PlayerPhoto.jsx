import { useEffect, useState } from "react";
import { assetUrl } from "../api.js";
import { initials } from "../lib/format.js";

// Shows the player's photo, or their initials when there is no photo (or it fails to load).
export default function PlayerPhoto({ player, className = "", textClass = "text-4xl" }) {
  const [failed, setFailed] = useState(false);
  const src = assetUrl(player?.photoUrl);

  useEffect(() => setFailed(false), [src]);

  return (
    <div className={`relative overflow-hidden bg-gradient-to-b from-[#1a3fa8] to-[#06124a] ${className}`}>
      {(!src || failed) && (
        <div className={`flex h-full w-full items-center justify-center font-display font-bold text-kpl-gold ${textClass}`}>
          {initials(player?.name) || "?"}
        </div>
      )}
      {src && !failed && (
        <img
          src={src}
          alt={player?.name || "Player"}
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}
