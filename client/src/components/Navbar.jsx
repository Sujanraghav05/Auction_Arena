import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { LEAGUE } from "../config.js";

export default function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  const link = ({ isActive }) =>
    `rounded-md px-3 py-1.5 text-sm font-semibold transition ${isActive ? "bg-kpl-gold text-kpl-navy" : "text-white/85 hover:bg-white/10"}`;
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-30 border-b border-kpl-gold/30 bg-[#050d36]/95 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Link to="/" onClick={close} className="flex items-center gap-2">
          <img src={LEAGUE.logo} alt="" className="h-9 w-auto" />
          <span className="hidden font-poster text-lg leading-none text-white sm:block">
            {LEAGUE.short} <span className="text-kpl-gold">{LEAGUE.season.toUpperCase()}</span>
          </span>
        </Link>

        <button
          type="button"
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="rounded-md border border-white/20 px-3 py-1.5 text-sm md:hidden"
        >
          {open ? "Close" : "Menu"}
        </button>

        <div className={`${open ? "flex" : "hidden"} absolute left-0 right-0 top-full flex-col gap-1 border-b border-kpl-gold/30 bg-[#050d36] p-3 md:static md:flex md:flex-row md:items-center md:gap-1 md:border-0 md:bg-transparent md:p-0`}>
          <NavLink to="/" end onClick={close} className={link}>Home</NavLink>
          <NavLink to="/players" onClick={close} className={link}>Players</NavLink>
          <NavLink to="/auction" onClick={close} className={link}>Live Auction</NavLink>
          <NavLink to="/points" onClick={close} className={link}>Points Table</NavLink>
          <NavLink to="/sponsors" onClick={close} className={link}>Sponsors</NavLink>
          {user?.role === "ADMIN" && <NavLink to="/admin" onClick={close} className={link}>Admin</NavLink>}
          <div className="mt-2 flex items-center gap-2 md:ml-3 md:mt-0">
            {user ? (
              <>
                <span className="text-xs text-white/60">{user.name} ({user.role})</span>
                <button onClick={() => { close(); logout(); }} className="btn btn-ghost !py-1">Logout</button>
              </>
            ) : (
              <Link to="/login" onClick={close} className="btn btn-gold !py-1">Login</Link>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
