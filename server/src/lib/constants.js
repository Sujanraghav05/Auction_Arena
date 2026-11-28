// KPL auction rules. Change these if another event uses different rules.

// Captain + icon player are fixed for every team and are not bought in the auction.
export const FIXED_SLOTS = 2;

// A team must always keep enough points to buy every empty squad slot at this price,
// otherwise it could spend everything on one star and never complete its squad.
export const MIN_PLAYER_PRICE = Number(process.env.MIN_PLAYER_PRICE) || 500;

// Default minimum raise between two bids (the admin can change it during the auction).
export const DEFAULT_BID_STEP = Number(process.env.DEFAULT_BID_STEP) || 100;

export const CATEGORIES = ["Batsman", "Bowler", "All Rounder", "Wicketkeeper"];
export const PROFICIENCIES = ["Right Hand", "Left Hand"];
