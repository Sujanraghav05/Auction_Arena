// KPL auction rules. Change these if another event uses different rules.

// Captain + icon player are fixed for every team and are not bought in the auction.
export const FIXED_SLOTS = 2;

// Default minimum raise between two bids (the admin can change it during the auction).
export const DEFAULT_BID_STEP = Number(process.env.DEFAULT_BID_STEP) || 100;

export const CATEGORIES = ["Batsman", "Bowler", "All Rounder", "Wicketkeeper"];
export const PROFICIENCIES = ["Right Hand", "Left Hand"];
