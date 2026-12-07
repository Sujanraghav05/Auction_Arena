import { useMemo, useState } from "react";
import api, { errorText } from "../../api.js";
import { detectColumns, normalizeCategory, normalizeProficiency, parseSpreadsheetFile, toPhotoUrl } from "../../lib/csv.js";

const FIELDS = [
  ["lotNumber", "S.No / Lot number"],
  ["name", "Player name *"],
  ["category", "Category"],
  ["proficiency", "Proficiency"],
  ["photo", "Photo link"],
  ["basePrice", "Base price (blank = 500)"],
];

// Import all registered players at once from the Google Form responses spreadsheet.
export default function CsvImport({ seasonId, onDone, notify }) {
  const [table, setTable] = useState(null); // { headers, rows, fileName }
  const [mapping, setMapping] = useState({});
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);

  async function chooseFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReport(null);
    setTable(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.length < 2) {
        notify({ type: "error", text: "That spreadsheet has no player rows. Choose a CSV, XLS, or XLSX file with a header row." });
        return;
      }
      const [headers, ...rows] = parsed;
      setTable({ headers, rows, fileName: file.name });
      setMapping(detectColumns(headers));
    } catch (error) {
      notify({ type: "error", text: error.message || "Could not read that spreadsheet." });
    }
  }

  const players = useMemo(() => {
    if (!table) return [];
    const cell = (row, key) => (mapping[key] >= 0 && mapping[key] != null ? (row[mapping[key]] ?? "").trim() : "");
    return table.rows.map((row, index) => ({
      name: cell(row, "name"),
      lotNumber: cell(row, "lotNumber") || String(index + 1),
      category: normalizeCategory(cell(row, "category")),
      proficiency: normalizeProficiency(cell(row, "proficiency")),
      photoUrl: toPhotoUrl(cell(row, "photo")),
      basePrice: String(cell(row, "basePrice")).replace(/[^\d]/g, ""),
      rawPhoto: cell(row, "photo"),
    }));
  }, [table, mapping]);

  const valid = players.filter((p) => p.name);
  const withPhoto = valid.filter((p) => p.photoUrl).length;
  const photoColumnButNoLinks = mapping.photo >= 0 && valid.some((p) => p.rawPhoto) && withPhoto === 0;

  async function runImport() {
    setBusy(true);
    const total = { created: 0, linked: 0, skipped: 0, lotNumbersUpdated: 0, invalid: [] };
    try {
      for (let start = 0; start < valid.length; start += 100) {
        const chunk = valid.slice(start, start + 100).map(({ rawPhoto, ...player }) => player);
        const { data } = await api.post("/api/players/bulk", { seasonId, players: chunk });
        total.created += data.created;
        total.linked += data.linked;
        total.skipped += data.skipped;
        total.lotNumbersUpdated += data.lotNumbersUpdated || 0;
        total.invalid.push(...data.invalid);
      }
      setReport(total);
      setTable(null);
      notify({
        type: "ok",
        text: `Imported ${total.created} new player${total.created === 1 ? "" : "s"}${total.skipped ? `, ${total.skipped} already existed` : ""}${total.lotNumbersUpdated ? `, updated ${total.lotNumbersUpdated} lot number${total.lotNumbersUpdated === 1 ? "" : "s"}` : ""}.`,
      });
      await onDone();
    } catch (error) {
      notify({ type: "error", text: errorText(error, "Import failed") });
      await onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-white/70">
        Google Form → Responses → <b>Link to Sheets</b> → in the sheet choose <b>File → Download</b> and select CSV or Excel (.xls/.xlsx), then pick that file here.
        If there is no S.No column, the CSV row order becomes the lot number. Existing players are skipped, so running the import twice is safe.
      </p>
      <input type="file" accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={chooseFile} className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-kpl-gold file:px-4 file:py-2 file:font-semibold file:text-kpl-navy" />

      {table && (
        <div className="space-y-3 rounded-lg border border-white/10 p-3">
          <p className="text-sm">
            <b>{table.fileName}</b>: {table.rows.length} rows found. Check that each field matches the right column:
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {FIELDS.map(([key, label]) => (
              <div key={key}>
                <label className="label">{label}</label>
                <select className="input" value={mapping[key] ?? -1} onChange={(e) => setMapping({ ...mapping, [key]: Number(e.target.value) })}>
                  <option value={-1}>— none —</option>
                  {table.headers.map((header, index) => <option key={index} value={index}>{header || `Column ${index + 1}`}</option>)}
                </select>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-white/50"><tr><th className="pr-3">S.No</th><th className="pr-3">Name</th><th className="pr-3">Category</th><th className="pr-3">Proficiency</th><th className="pr-3">Base</th><th>Photo</th></tr></thead>
              <tbody>
                {players.slice(0, 5).map((p, index) => (
                  <tr key={index} className="border-t border-white/10">
                    <td className="py-1 pr-3">{p.lotNumber || "—"}</td>
                    <td className="py-1 pr-3">{p.name || <span className="text-red-300">missing</span>}</td>
                    <td className="pr-3">{p.category}</td>
                    <td className="pr-3">{p.proficiency || "—"}</td>
                    <td className="pr-3">{p.basePrice || "500"}</td>
                    <td>{p.photoUrl ? "link ok" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-white/50">Showing the first 5 of {players.length} rows. {valid.length} have a name and will be imported; {withPhoto} have a usable photo link.</p>
          {photoColumnButNoLinks && (
            <p className="rounded bg-amber-500/20 px-3 py-2 text-xs text-amber-200">
              The photo column has no usable links. You can still import and add photos one by one afterwards.
            </p>
          )}
          <div className="flex gap-2">
            <button onClick={runImport} disabled={busy || valid.length === 0 || mapping.name == null || mapping.name < 0} className="btn btn-gold">
              {busy ? "Importing..." : `Import ${valid.length} players`}
            </button>
            <button onClick={() => setTable(null)} disabled={busy} className="btn btn-ghost">Cancel</button>
          </div>
        </div>
      )}

      {report && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-900/30 p-3 text-sm">
          <p>Added {report.created} new, {report.linked} linked from earlier seasons, {report.skipped} skipped (already in this season){report.lotNumbersUpdated ? `, ${report.lotNumbersUpdated} lot numbers updated` : ""}.</p>
          {report.invalid.length > 0 && (
            <p className="mt-1 text-amber-200">Not imported: {report.invalid.map((item) => `row ${item.row} (${item.reason})`).join(", ")}</p>
          )}
        </div>
      )}
    </div>
  );
}
