import { CATEGORIES } from "./constants.js";

// Thrown for bad input so routes can answer 400 with a readable message.
export class ValidationError extends Error {}

// Turns whatever someone typed in the Google Form ("all-rounder", "Bowling", "WK"...)
// into one of the standard categories. Unknown text is kept so an admin can see and fix it.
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
  if (!text) return null;
  const t = text.toLowerCase();
  if (t.includes("right")) return "Right Hand";
  if (t.includes("left")) return "Left Hand";
  return text.slice(0, 40);
}

export function isStandardCategory(value) {
  return CATEGORIES.includes(value);
}

const DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_CHARS = 1_500_000;

// Accepts an uploaded photo (data URL) or an http(s) link. Returns the parsed pieces or throws.
export function parsePhotoInput(photo) {
  if (photo === undefined) return { change: false };
  if (photo === null || photo === "") return { change: true, photoUrl: null, photoData: null };
  if (typeof photo !== "string") throw new ValidationError("Photo must be an image upload or a link");
  if (photo.startsWith("data:")) {
    if (!DATA_URL.test(photo)) throw new ValidationError("Photo must be a PNG, JPG, WEBP or GIF image");
    if (photo.length > MAX_PHOTO_CHARS) throw new ValidationError("Photo is too large. Use an image under 1 MB.");
    return { change: true, photoUrl: null, photoData: photo };
  }
  if (!/^https?:\/\/\S+$/i.test(photo) || photo.length > 2000) {
    throw new ValidationError("Photo link must start with http:// or https://");
  }
  return { change: true, photoUrl: photo, photoData: null };
}

// Shape sent to the browser. Uploaded photos are served from their own cacheable URL so the
// player list stays small even with 100+ players.
export function toPublicPlayer(player) {
  const { photoData, hasPhotoData, bowlingStyle, stats, ...rest } = player;
  const version = player.updatedAt ? new Date(player.updatedAt).getTime() : 0;
  return {
    ...rest,
    photoUrl: hasPhotoData ? `/api/players/${player.id}/photo?v=${version}` : player.photoUrl || null,
  };
}

export const PLAYER_LIST_SELECT = {
  id: true,
  name: true,
  category: true,
  proficiency: true,
  photoUrl: true,
  hasPhotoData: true,
  basePrice: true,
  status: true,
  createdAt: true,
  updatedAt: true,
};

export function cleanName(raw) {
  return String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function parseBasePrice(raw, fallback = 500) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 1_000_000) throw new ValidationError("Base price must be a positive whole number");
  return n;
}

export function parseLotNumber(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const n = Number(String(raw).trim());
  if (!Number.isSafeInteger(n) || n <= 0 || n > 1_000_000) {
    throw new ValidationError("S.No / lot number must be a positive whole number");
  }
  return n;
}
