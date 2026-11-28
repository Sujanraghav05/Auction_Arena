import { PRICE_UNIT, PRICE_UNIT_BEFORE } from "../config.js";

export const fmt = (n) => Number(n ?? 0).toLocaleString("en-IN");

export const fmtPrice = (n) => (PRICE_UNIT_BEFORE ? `${PRICE_UNIT}${fmt(n)}` : `${fmt(n)} ${PRICE_UNIT}`);

export const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

export const STATUS_LABEL = {
  UNSOLD_POOL: "In pool",
  IN_AUCTION: "On the block",
  SOLD: "Sold",
  UNSOLD: "Unsold",
};
