# KPL Auction: Kodambakkam Premier League

Live player auction website: players with profile cards, live bidding, a public points table,
sponsors, and an admin panel. Built from the AuctionArena project.

**Stack:** React + Tailwind (client), Node + Express + Socket.IO (server), PostgreSQL on Neon (database).

## What is in this version

| You asked for | Where it is |
|---|---|
| Home page like the poster | `/` (KPL header, active season name, Drugs Free Society, live player card, sponsors) |
| Player profile like the poster | `/players/:id` (photo, Name, Proficiency, Category, Base Price, auction rate history) |
| Only category, proficiency, name, image, base price (default 200) | No matches / runs / average anywhere |
| No timer, but an End Auction button | Admin → Live auction → **End Auction** (also shown on the Live Auction page for the admin) |
| Every player in the admin pool links to their profile | Admin → Player pool |
| Points table for all 8 teams | `/points` (public, updates by itself after every sale) |
| Export final team lists | Admin → Teams → **Export team list (CSV)** |
| Sponsors from the poster, admin-only editing | `/sponsors` (admin sees Add / Edit / Remove) |
| Login that never expires | Tokens have no expiry |
| Players from the Google Form | Admin → Player pool → **Import from Google Form** (CSV, XLS, or XLSX) |

## Update your live site (already deployed on Render + Cloudflare Pages)

1. Copy the files from this zip over your project folder. **Keep your own `.env` and `.env.local` files** (they are not in this zip).
2. Commit and push:
   ```
   git add .
   git commit -m "KPL auction version"
   git push
   ```
3. Render rebuilds the server. Its build runs `prisma db push`, which only **adds** the new tables/columns. It does not delete your data. Check the Render log says the database is in sync.
4. Cloudflare Pages rebuilds the website. Then refresh the site (on phones close and reopen the tab).
5. Open `https://<your-render-url>/health`. It should say `ok`.

## First-time setup (about 10 minutes)

1. Log in as admin → **Admin → Seasons** → create or rename a season → **Make active**.
2. **Teams** tab → add the 8 teams (name, short name, captain, icon). Defaults are 50,000 total, 20,000 for captain + icon, and 30,000 for 11 auction players (13 total including captain + icon).
3. **Player pool** tab → import the Google Form players (below) or add them one by one.
4. Every captain registers on the site. Then **Users** tab → set them to *Team captain* and pick their team.
5. **Live auction** tab → pick a player → **Start this player**. Captains bid on their phones; the admin can also bid for a team and undo a mistaken bid.
6. When the shouting stops, press **End Auction**: the player goes to the highest bidder (or becomes *unsold* if nobody bid). The points table updates immediately.

Before the real event, press **Seasons → Reset this season's auction** after your practice run.

## Getting the 104 players in from the Google Form

1. In the Form: **Responses → Link to Sheets**. In the sheet: **File → Download** → choose CSV or Microsoft Excel (.xls/.xlsx).
2. Admin → Player pool → **Import from Google Form** → choose that file.
3. The site guesses which column is S.No / Name / Category / Proficiency / Photo. Check the dropdowns and the preview, then press Import. S.No is saved as that season's lot number; if no S.No column exists, CSV row order is used. Players assigned as captain or icon are excluded from lot numbers, and the remaining lots are renumbered sequentially at startup and when those assignments change. In Live Auction, the admin can enter the announced lot number to start that player. Re-importing updates lot numbers for existing players.

**Photos:** Google Forms stores uploaded photos in the form owner's Google Drive. For them to show on the site, open that Drive folder (named like "<form name> (File responses)") → Share → *Anyone with the link: Viewer*.
Drive links can load slowly or stop working, so for photos that matter use **Edit → choose photo**, which stores the photo in your own database permanently.

## Auction rules built in

- Each team has 50,000 points. Captain + icon are fixed and cost 20,000 together, leaving 30,000 to spend on 11 auction players (squad of 13 total). All three numbers can be edited per team.
- Teams may bid any amount up to their remaining auction points; no points are reserved for future players.
- The first bid can be the base price; after that each bid must beat the last by the minimum raise (default 100, the admin can change it live).
- Any team can place the next valid bid, including the team currently in the lead. Accepted bids are broadcast to everyone in the live auction.
- A team cannot bid once its squad is full.

## Accounts

- Logins do not expire. Roles are checked on the server every time, so removing someone's admin or captain access works immediately.
- Changing `JWT_SECRET` on Render logs everybody out.
- Google sign-in is not included. With 8 captains and one admin, email + password is simpler and has nothing extra to set up.

## Run it on your computer

```
npm install --prefix server
npm install --prefix client
cd server
npm run prisma:push
npm run dev            # backend on http://localhost:4000
```
In a second terminal: `cd client && npm run dev` (website on http://localhost:5173).

## Using it for another event

Branding lives in `client/src/config.js` (league name, season, tagline, logo in `client/public/brand/`),
the default sponsors in `server/src/lib/bootstrap.js` (logos in `client/public/sponsors/`), and the points rules are set per team in the Teams tab.

## Security

- Never commit `.env` or `.env.local` (they hold your database password). Both are in `.gitignore`.
- If a database password or storage key was ever pasted into a chat or email, rotate it in the Neon dashboard.
