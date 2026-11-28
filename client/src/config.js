// Branding for this deployment. To run the same site for another event, change only this file
// (and the logo in public/brand and the default sponsors in server/src/lib/bootstrap.js).
export const LEAGUE = {
  name: "Kodambakkam Premier League",
  short: "KPL",
  season: "Season 3",
  tagline: "Drugs Free Society",
  logo: "/brand/kpl-logo.png",
};

// Auction prices are in points. To show rupees instead, set PRICE_UNIT to "₹" and PRICE_UNIT_BEFORE to true.
export const PRICE_UNIT = "pts";
export const PRICE_UNIT_BEFORE = false;

export const CATEGORIES = ["Batsman", "Bowler", "All Rounder", "Wicketkeeper"];
export const PROFICIENCIES = ["Right Hand", "Left Hand"];
export const DEFAULT_BASE_PRICE = 500;
