import { useState } from "react";
import { errorText } from "../../api.js";
import { CATEGORIES, DEFAULT_BASE_PRICE, PROFICIENCIES } from "../../config.js";
import { compressImage } from "../../lib/images.js";
import PlayerPhoto from "../PlayerPhoto.jsx";

// Used for adding a player and for editing one. Only the fields from the poster:
// name, category, proficiency, base price and photo.
export default function PlayerForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    name: initial?.name || "",
    category: initial?.category || "All Rounder",
    proficiency: initial?.proficiency || "Right Hand",
    basePrice: initial?.basePrice ?? DEFAULT_BASE_PRICE,
  });
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged, "" = remove, data URL = new photo
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const categories = CATEGORIES.includes(form.category) ? CATEGORIES : [form.category, ...CATEGORIES];
  const proficiencies = !form.proficiency || PROFICIENCIES.includes(form.proficiency) ? PROFICIENCIES : [form.proficiency, ...PROFICIENCIES];
  const preview = photo === undefined ? initial : photo === "" ? { name: form.name } : { name: form.name, photoUrl: photo };

  async function choosePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setPhoto(await compressImage(file, { maxSize: 700, type: "image/jpeg", quality: 0.85 }));
      setError("");
    } catch (photoError) {
      setError(photoError.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = { ...form, basePrice: Number(form.basePrice) };
      if (photo !== undefined) payload.photo = photo;
      await onSubmit(payload);
      if (!initial) {
        setForm({ name: "", category: form.category, proficiency: form.proficiency, basePrice: form.basePrice });
        setPhoto(undefined);
      }
    } catch (requestError) {
      setError(errorText(requestError, "Could not save the player"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label">Name</label>
        <input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </div>
      <div>
        <label className="label">Category</label>
        <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Proficiency</label>
        <select className="input" value={form.proficiency} onChange={(e) => setForm({ ...form, proficiency: e.target.value })}>
          {proficiencies.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Base price</label>
        <input required type="number" min="1" className="input" value={form.basePrice} onChange={(e) => setForm({ ...form, basePrice: e.target.value })} />
      </div>
      <div className="flex items-end gap-3">
        <PlayerPhoto player={preview} className="h-16 w-14 shrink-0 rounded" textClass="text-xl" />
        <div className="min-w-0">
          <label className="label">Photo</label>
          <input type="file" accept="image/*" onChange={choosePhoto} className="w-full text-xs text-white/70 file:mr-2 file:rounded file:border-0 file:bg-white/15 file:px-2 file:py-1 file:text-white" />
          {initial && (initial.photoUrl || photo) && photo !== "" && (
            <button type="button" onClick={() => setPhoto("")} className="mt-1 text-xs text-red-300 underline">Remove photo</button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={busy} className="btn btn-gold">{busy ? "Saving..." : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-ghost">Cancel</button>}
      </div>
    </form>
  );
}
