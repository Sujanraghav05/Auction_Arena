import prisma from "../db.js";

// The five sponsors printed on the KPL poster. Their logos ship with the website
// (client/public/sponsors). After the first start, only the admin changes this list.
const DEFAULT_SPONSORS = [
  { name: "Star Sports", logoUrl: "/sponsors/star-sports.png" },
  { name: "Dream11", logoUrl: "/sponsors/dream11.png" },
  { name: "Naturals", logoUrl: "/sponsors/naturals.png" },
  { name: "Apollo Hospitals", logoUrl: "/sponsors/apollo.png" },
  { name: "RKG Group", logoUrl: "/sponsors/rkg-group.png" },
];

export async function seedDefaultSponsors() {
  const done = await prisma.setting.findUnique({ where: { key: "sponsorsSeeded" } });
  if (done) return; // seeded once; if the admin later removes them, they stay removed
  if ((await prisma.sponsor.count()) === 0) {
    await prisma.sponsor.createMany({ data: DEFAULT_SPONSORS.map((s, position) => ({ ...s, position })) });
  }
  await prisma.setting.upsert({
    where: { key: "sponsorsSeeded" },
    update: { value: "1" },
    create: { key: "sponsorsSeeded", value: "1" },
  });
}

// If the server restarted while a player was on the block, that live bidding is gone.
// Put the player back in the pool so the admin can simply start them again.
export async function recoverInterruptedAuction() {
  await prisma.auctionResult.updateMany({ where: { status: "IN_AUCTION" }, data: { status: "UNSOLD_POOL" } });
  await prisma.player.updateMany({ where: { status: "IN_AUCTION" }, data: { status: "UNSOLD_POOL" } });
}

export async function migrateBasePriceDefaults() {
  const migrationKey = "basePriceDefaultMigratedTo200";
  const done = await prisma.setting.findUnique({ where: { key: migrationKey } });
  if (done) return;

  await prisma.player.updateMany({
    where: { basePrice: 500 },
    data: { basePrice: 200 },
  });
  await prisma.setting.upsert({
    where: { key: migrationKey },
    update: { value: "1" },
    create: { key: migrationKey, value: "1" },
  });
}

export async function migrateDefaultSquadSize() {
  const migrationKey = "defaultSquadSizeMigratedTo13";
  const done = await prisma.setting.findUnique({ where: { key: migrationKey } });
  if (done) return;

  await prisma.$transaction([
    prisma.team.updateMany({
      where: { squadSize: 11 },
      data: { squadSize: 13 },
    }),
    prisma.setting.upsert({
      where: { key: migrationKey },
      update: { value: "1" },
      create: { key: migrationKey, value: "1" },
    }),
  ]);
}

export async function readSetting(key) {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function writeSetting(key, value) {
  await prisma.setting.upsert({ where: { key }, update: { value: String(value) }, create: { key, value: String(value) } });
}
