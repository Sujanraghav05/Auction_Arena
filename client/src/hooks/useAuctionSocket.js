import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { API_URL } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";

// Connects to the live auction. Everyone (even logged-out visitors) can watch;
// the login token is only needed to bid or to run the auction.
export function useAuctionSocket({ onPointsChanged, onAuctionReset } = {}) {
  const { token } = useAuth();
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [socket, setSocket] = useState(null);
  const callbacks = useRef({});
  callbacks.current = { onPointsChanged, onAuctionReset };

  useEffect(() => {
    const instance = io(API_URL, { auth: { token } });
    setSocket(instance);
    instance.on("connect", () => {
      setConnected(true);
      setError("");
    });
    instance.on("disconnect", () => setConnected(false));
    instance.on("connect_error", (connectError) => {
      setConnected(false);
      setError(`Could not connect to the auction: ${connectError.message}`);
    });
    instance.on("auction:update", setState);
    instance.on("auction:error", (message) => setError(message));
    instance.on("points:changed", () => callbacks.current.onPointsChanged?.());
    instance.on("auction:resetComplete", (info) => callbacks.current.onAuctionReset?.(info));
    return () => {
      instance.disconnect();
    };
  }, [token]);

  return { socket, state, connected, error, setError };
}
