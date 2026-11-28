import { Router } from "express";
import prisma from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN")];

const BUNDLED_LOGO = /^\/sponsors\/[a-z0-9-]+\.(png|jpe?g|webp|svg)$/;
const DATA_LOGO = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function readLogo(value) {
  if (typeof value !== "string" || !value) throw badRequest("Please choose a logo image");
  if (value.startsWith("data:")) {
    if (!DATA_LOGO.test(value)) throw badRequest("Logo must be a PNG, JPG, WEBP or GIF image");
    if (value.length > 1_500_000) throw badRequest("Logo is too large. Use an image under 1 MB.");
    return value;
  }
  if (BUNDLED_LOGO.test(value)) return value;
  if (/^https:\/\/\S+$/i.test(value) && value.length <= 2000) return value;
  throw badRequest("Logo must be an uploaded image or an https link");
}

function readWebsite(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (!/^https?:\/\/\S+$/i.test(text) || text.length > 500) throw badRequest("Website must start with http:// or https://");
  return text;
}

function badRequest(message) {
  const error = new Error(message);
  error.isValidation = true;
  return error;
}

function fail(res, error, fallback) {
  if (error.isValidation) return res.status(400).json({ error: error.message });
  if (error.code === "P2025") return res.status(404).json({ error: "Sponsor not found" });
  console.error(fallback, error);
  return res.status(500).json({ error: fallback });
}

// Public: everyone sees the sponsors
router.get("/", async (req, res) => {
  try {
    const sponsors = await prisma.sponsor.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    res.json(sponsors);
  } catch (error) {
    fail(res, error, "Could not load sponsors");
  }
});

// Admin only: add, edit, remove
router.post("/", ...admin, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim().slice(0, 80);
    if (!name) throw badRequest("Sponsor name is required");
    const last = await prisma.sponsor.findFirst({ orderBy: { position: "desc" }, select: { position: true } });
    const sponsor = await prisma.sponsor.create({
      data: { name, logoUrl: readLogo(req.body.logoUrl), websiteUrl: readWebsite(req.body.websiteUrl), position: (last?.position ?? -1) + 1 },
    });
    res.status(201).json(sponsor);
  } catch (error) {
    fail(res, error, "Could not add the sponsor");
  }
});

router.put("/:id", ...admin, async (req, res) => {
  try {
    const data = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim().slice(0, 80);
      if (!name) throw badRequest("Sponsor name cannot be empty");
      data.name = name;
    }
    if (req.body.logoUrl !== undefined) data.logoUrl = readLogo(req.body.logoUrl);
    if (req.body.websiteUrl !== undefined) data.websiteUrl = readWebsite(req.body.websiteUrl);
    const sponsor = await prisma.sponsor.update({ where: { id: req.params.id }, data });
    res.json(sponsor);
  } catch (error) {
    fail(res, error, "Could not update the sponsor");
  }
});

router.delete("/:id", ...admin, async (req, res) => {
  try {
    await prisma.sponsor.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (error) {
    fail(res, error, "Could not remove the sponsor");
  }
});

export default router;
