// Reads CSV and Excel spreadsheets downloaded from Google Form responses.
import * as XLSX from "@e965/xlsx";

export function parseCsv(input) {
  const text = String(input).replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((value) => value.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
    } else field += char;
  }
  if (field !== "" || row.length) endRow();
  return rows;
}

export async function parseSpreadsheetFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (extension === "csv") return parseCsv(await file.text());
  if (extension !== "xls" && extension !== "xlsx") {
    throw new Error("Choose a CSV, XLS, or XLSX file");
  }

  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];

  return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], {
    header: 1,
    defval: "",
    raw: false,
  })
    .map((row) => row.map((value) => String(value ?? "")))
    .filter((row) => row.some((value) => value.trim() !== ""));
}

// Guess which spreadsheet column is which, from the question text typed in the Google Form.
export function detectColumns(headers) {
  const find = (test, avoid) =>
    headers.findIndex((header) => {
      const h = header.toLowerCase();
      return test.test(h) && !(avoid && avoid.test(h));
    });
  const name = find(/name/, /(father|mother|team|nick|school|college|parent)/);
  return {
    name,
    category: find(/(categor|player type|playing role|^role)/),
    proficiency: find(/(proficien|batting hand|handed|\bhand\b|batting style|^style)/),
    photo: find(/(photo|image|picture|\bpic\b|upload|drive)/),
    basePrice: find(/(base price|^price)/),
    lotNumber: headers.findIndex((header) =>
      /^(sno|slno|srno|serial(?:no|number)?|lot(?:no|number)?)$/.test(header.toLowerCase().replace(/[^a-z0-9]/g, ""))
    ),
  };
}

// Google Form file uploads arrive as Drive links, which a website cannot show directly.
// This turns them into an image link (works once the Drive folder is shared with "anyone with the link").
export function toPhotoUrl(raw) {
  const first = String(raw || "").split(/[,\s;]+/).find(Boolean);
  if (!first) return "";
  if (/(drive|docs)\.google\.com/.test(first)) {
    const match = first.match(/(?:[?&]id=|\/d\/)([A-Za-z0-9_-]{10,})/);
    return match ? `https://drive.google.com/thumbnail?id=${match[1]}&sz=w800` : "";
  }
  return /^https?:\/\//i.test(first) ? first : "";
}

export function normalizeCategory(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "Not specified";
  const t = text.toLowerCase().replace(/[^a-z]/g, "");
  if (t.includes("allround")) return "All Rounder";
  if (t.includes("wicket") || t === "wk" || t.includes("keeper")) return "Wicketkeeper";
  if (t.includes("bowl")) return "Bowler";
  if (t.includes("bat")) return "Batsman";
  return text.slice(0, 40);
}

export function normalizeProficiency(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const t = text.toLowerCase();
  if (t.includes("right")) return "Right Hand";
  if (t.includes("left")) return "Left Hand";
  return text.slice(0, 40);
}
