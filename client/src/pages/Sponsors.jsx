import { useEffect, useState } from "react";
import api, { assetUrl, errorText } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { compressImage } from "../lib/images.js";

function LogoPicker({ value, onChange, onError }) {
  async function pick(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      onChange(await compressImage(file, { maxSize: 500, type: "image/png" }));
    } catch (error) {
      onError(error.message);
    }
  }
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-16 w-28 items-center justify-center rounded-lg bg-white p-1">
        {value ? <img src={assetUrl(value)} alt="Logo preview" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-slate-500">No logo</span>}
      </div>
      <input type="file" accept="image/*" onChange={pick} className="min-w-0 text-xs text-white/70 file:mr-2 file:rounded file:border-0 file:bg-white/15 file:px-3 file:py-1.5 file:text-white" />
    </div>
  );
}

function SponsorForm({ initial, onSave, onCancel, submitLabel }) {
  const [form, setForm] = useState({ name: initial?.name || "", logoUrl: initial?.logoUrl || "", websiteUrl: initial?.websiteUrl || "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSave(form);
    } catch (requestError) {
      setError(errorText(requestError, "Could not save the sponsor"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="label">Sponsor name</label>
        <input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </div>
      <div>
        <label className="label">Logo</label>
        <LogoPicker value={form.logoUrl} onChange={(logoUrl) => setForm({ ...form, logoUrl })} onError={setError} />
      </div>
      <div>
        <label className="label">Website (optional)</label>
        <input className="input" placeholder="https://" value={form.websiteUrl} onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })} />
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy || !form.logoUrl} className="btn btn-gold">{busy ? "Saving..." : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-ghost">Cancel</button>}
      </div>
    </form>
  );
}

export default function Sponsors() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [sponsors, setSponsors] = useState(null);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = () =>
    api.get("/api/sponsors")
      .then(({ data }) => (setSponsors(data), setError("")))
      .catch((requestError) => setError(errorText(requestError, "Could not load sponsors")));

  useEffect(() => { load(); }, []);

  async function remove(sponsor) {
    if (!window.confirm(`Remove ${sponsor.name} from the sponsors?`)) return;
    try {
      await api.delete(`/api/sponsors/${sponsor.id}`);
      await load();
    } catch (requestError) {
      setError(errorText(requestError, "Could not remove the sponsor"));
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-poster text-3xl uppercase"><span className="gold-text">Our Sponsors</span></h1>
        {isAdmin && !adding && <button onClick={() => setAdding(true)} className="btn btn-gold">+ Add sponsor</button>}
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/60 bg-red-900/40 px-3 py-2 text-red-200">{error}</p>}

      {isAdmin && adding && (
        <div className="panel mb-6 p-5">
          <h2 className="mb-3 font-display text-lg font-semibold">New sponsor</h2>
          <SponsorForm
            submitLabel="Add sponsor"
            onCancel={() => setAdding(false)}
            onSave={async (form) => {
              await api.post("/api/sponsors", form);
              setAdding(false);
              await load();
            }}
          />
        </div>
      )}

      {!sponsors && !error && <p className="text-white/60">Loading sponsors...</p>}
      {sponsors?.length === 0 && <p className="text-white/60">No sponsors yet.{isAdmin ? " Use “Add sponsor” to add one." : ""}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sponsors?.map((sponsor) => (
          <div key={sponsor.id} className="panel p-4">
            {editingId === sponsor.id ? (
              <SponsorForm
                initial={sponsor}
                submitLabel="Save"
                onCancel={() => setEditingId(null)}
                onSave={async (form) => {
                  await api.put(`/api/sponsors/${sponsor.id}`, form);
                  setEditingId(null);
                  await load();
                }}
              />
            ) : (
              <>
                <div className="flex h-32 items-center justify-center rounded-xl border-2 border-kpl-gold/60 bg-white p-3">
                  <img src={assetUrl(sponsor.logoUrl)} alt={sponsor.name} loading="lazy" className="max-h-full max-w-full object-contain" />
                </div>
                <p className="mt-3 text-center font-display text-lg font-semibold">{sponsor.name}</p>
                {sponsor.websiteUrl && (
                  <a href={sponsor.websiteUrl} target="_blank" rel="noreferrer noopener" className="block truncate text-center text-xs text-kpl-gold underline">
                    {sponsor.websiteUrl.replace(/^https?:\/\//, "")}
                  </a>
                )}
                {isAdmin && (
                  <div className="mt-3 flex justify-center gap-2">
                    <button onClick={() => setEditingId(sponsor.id)} className="btn btn-ghost !py-1">Edit</button>
                    <button onClick={() => remove(sponsor)} className="btn btn-red !py-1">Remove</button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
