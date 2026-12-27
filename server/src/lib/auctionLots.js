export async function renumberAuctionLots(tx, seasonId) {
  const teams = await tx.team.findMany({
    where: { seasonId },
    select: { captainPlayerId: true, iconPlayerId: true },
  });
  const fixedPlayerIds = new Set(
    teams.flatMap((team) => [team.captainPlayerId, team.iconPlayerId].filter(Boolean))
  );
  const results = await tx.auctionResult.findMany({
    where: { seasonId },
    select: { id: true, playerId: true, lotNumber: true, player: { select: { name: true } } },
    orderBy: [{ lotNumber: "asc" }, { player: { name: "asc" } }],
  });

  let lotNumber = 0;
  for (const result of results) {
    if (fixedPlayerIds.has(result.playerId)) {
      if (result.lotNumber !== null) {
        await tx.auctionResult.update({ where: { id: result.id }, data: { lotNumber: null } });
      }
      continue;
    }
    lotNumber += 1;
    if (result.lotNumber !== lotNumber) {
      await tx.auctionResult.update({
        where: { id: result.id },
        data: { lotNumber },
      });
    }
  }
}
