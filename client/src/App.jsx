import { Suspense, lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import Home from "./pages/Home.jsx";
import Players from "./pages/Players.jsx";
import AuctionRoom from "./pages/AuctionRoom.jsx";
import PointsTable from "./pages/PointsTable.jsx";
import Sponsors from "./pages/Sponsors.jsx";
import Login from "./pages/Login.jsx";
import { useAuth } from "./context/AuthContext.jsx";

// Loaded only when opened: keeps the first page load small on phones (the charts library is large).
const PlayerProfile = lazy(() => import("./pages/PlayerProfile.jsx"));
const Admin = lazy(() => import("./pages/Admin.jsx"));

function AdminOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-6 text-white/60">Loading...</p>;
  if (user?.role !== "ADMIN") {
    return (
      <p className="mx-auto max-w-md p-8 text-center text-white/70">
        This page is for the admin. <Link to="/login" className="text-kpl-gold underline">Log in</Link> with the admin account.
      </p>
    );
  }
  return children;
}

export default function App() {
  return (
    <div className="min-h-screen pb-10">
      <Navbar />
      <Suspense fallback={<p className="p-6 text-white/60">Loading...</p>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:id" element={<PlayerProfile />} />
        <Route path="/auction" element={<AuctionRoom />} />
        <Route path="/points" element={<PointsTable />} />
        <Route path="/sponsors" element={<Sponsors />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<AdminOnly><Admin /></AdminOnly>} />
        <Route path="*" element={<p className="p-10 text-center text-white/70">Page not found. <Link to="/" className="text-kpl-gold underline">Go home</Link></p>} />
      </Routes>
      </Suspense>
    </div>
  );
}
