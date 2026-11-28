import { useEffect, useState } from "react";
import api, { errorText } from "../../api.js";

function UserRow({ user, teams, notify, onSaved }) {
  const [role, setRole] = useState(user.role);
  const [teamId, setTeamId] = useState(user.teamId || "");
  const [busy, setBusy] = useState(false);
  const changed = role !== user.role || (role === "TEAM" && teamId !== (user.teamId || ""));

  async function save() {
    setBusy(true);
    try {
      await api.patch(`/api/users/${user.id}/role`, { role, teamId: role === "TEAM" ? teamId : null });
      notify({ type: "ok", text: `${user.name} is now ${role}.` });
      await onSaved();
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Could not change the role") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{user.name}</p>
        <p className="truncate text-xs text-white/60">{user.email}</p>
      </div>
      <select aria-label={`Role for ${user.name}`} className="input !w-32" value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="VIEWER">Viewer</option>
        <option value="TEAM">Team captain</option>
        <option value="ADMIN">Admin</option>
      </select>
      {role === "TEAM" && (
        <select aria-label={`Team for ${user.name}`} className="input !w-44" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">Choose team...</option>
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      )}
      <button onClick={save} disabled={busy || !changed || (role === "TEAM" && !teamId)} className="btn btn-gold !py-1">Save</button>
    </li>
  );
}

// People register themselves as viewers; the admin gives team captains their team here.
export default function UsersPanel({ teams, notify }) {
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState("");

  const load = () =>
    api.get("/api/users")
      .then(({ data }) => setUsers(data))
      .catch((error) => notify({ type: "error", text: errorText(error, "Could not load users") }));

  useEffect(() => { load(); }, []);

  const term = search.trim().toLowerCase();
  const visible = (users || []).filter((u) => !term || u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term));

  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-poster text-xl uppercase text-kpl-gold">Users and team captains</h3>
        <input aria-label="Search users" placeholder="Search name or email..." className="input !w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <p className="mb-3 text-sm text-white/60">
        Each captain registers on the site first. Then choose “Team captain” here and pick their team so they can bid. Changes apply immediately.
      </p>
      {!users && <p className="text-white/60">Loading users...</p>}
      <ul className="divide-y divide-white/10">
        {visible.map((user) => <UserRow key={`${user.id}-${user.role}-${user.teamId}`} user={user} teams={teams} notify={notify} onSaved={load} />)}
      </ul>
      {users && visible.length === 0 && <p className="py-3 text-white/60">No users found.</p>}
    </div>
  );
}
