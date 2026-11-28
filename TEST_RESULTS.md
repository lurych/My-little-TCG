# Automated Test & Verification Results

## 1. Main Regression & E2E Test Suite
Executed via `npm test` (`tsx src/tests/runAllTests.ts`):
- **Total Tests**: `96`
- **Passed**: `96`
- **Failed**: `0`

## 2. Cloud Firestore Security Rules & Blueprint Validation
Executed via `npx tsx firestore.rules.test.ts` and `npx eslint firestore.rules`:
- **`firestore.rules.test.ts`**: `PASS` — All 12 security & blueprint invariants verified (owner/admin isolation, public vs. private email separation, immutable role/uid/createdAt, save schema key-count limit `<= 80`, default deny).
- **`npx eslint firestore.rules`**: `PASS` — `0` errors, `0` warnings.

## 3. Build & Static Type Verification
- **`npm run build` (`compile_applet`)**: `PASS` — Vite + PWA production bundle compiled cleanly.
- **`npm run lint` (`tsc --noEmit`)**: `PASS` — `0` TypeScript errors across client, server, and test suites.

## 4. Live HTTP Security & API Probes (`http://127.0.0.1:3000`)
- `GET /api/health` -> `HTTP 200` (`application/json`) — `cardsLoaded: 1022`, `version: "Open Playtest v0.9.0"`.
- `POST /api/auth/login` with malformed JSON `{bad json` -> `HTTP 400` (`application/json`) — `{"error":"Malformed JSON request body."}` (zero HTML, zero stack trace).
- `PUT /api/account/save` (unauthenticated) -> `HTTP 401` (`application/json`) — `{"error":"Not signed in."}`.
- `POST /api/auth/change-password` (unauthenticated) -> `HTTP 401` (`application/json`) — `{"error":"Not signed in."}`.
- `POST /api/auth/login` with `Origin: https://evil.example` -> `HTTP 403` (`application/json`) — `{"error":"Cross-site request blocked."}`.
- `GET /api/dev/cms/state` (unauthenticated) -> `HTTP 401` (`application/json`) — Developer authorization required.
- `GET /api/nonexistent-route` -> `HTTP 404` (`application/json`) — `{"error":"API endpoint not found."}`.

---

## 5. Highlighted Verified Test Suites (`96/96`)
- **Catalog, Deck & Serialization (5 tests)**: Loads all `1,022` official cards across `7` sets (`SD01`, `BP01`–`BP04`, `PR`, `TK`); validates all 8 starter/boss decks (`50/15/4/1`), Story title/stage rules, Everyday Scene exemption, and PlainText / DreamTCG / TCGArena / MLPDBTTS / JSON roundtrips.
- **Core Rules Engine, AI, Events, Items & Tutorial (9 tests)**: Match setup & opening phases, Contact ties & Stage IV victory, 10-match AI vs AI simulation (`0` errors), pre-match dice roll-off, strict legal AI actions & item adornment rules, targeted Events, modal/top-N interactive Events, Item activation & Contact protection, and 8-Lesson scripted tutorial.
- **RPG World, Cosmetics, Sleeves, Anti-Exploit & Auth Store (20 tests)**: Explorer region unlocking, cosmetic/avatar uniqueness (`79+` equippable items across 6 slots, `11+` skins, `10` collections), Saved Outfits & v4 migration, 24 NPCs & 33 Quests integrity, scaled card pools, 16 unique Card Sleeves, idempotent dialogue/POI/quest claims, authoritative `accountStore` concurrency & `409` checks, and Chat store limits/blocking/reporting.
- **Official Kayou Comprehensive Rules v1.3.0 Audit Suite (`TEST A`–`TEST H` + Live E2E, 10 tests)**: Full 7-step setup, sequential Mulligan + `bottomOrder`, Turns 1–2 Contact skip, Turn 3 Contact, Inspo Boost priority, 1-Item replacement, Upkeep Rival-first `<Present>`, empty-deck loss, End Phase 10-card limit, deck legality, and live WebSocket E2E.
- **Card Effects, Built-In Scans, Classification, Appear & Developer CMS (`TEST I`–`TEST Y1`, 33 tests)**: All `42/42` Built-In Official Scans verified on disk, 1,022-card Effect Catalog audit, interactive target selection, Pre-plan/Activated/Appear/Farewell abilities, Developer Control Centre, BP03-GR11 fix, Global Developer CMS & **IMPORT TO GAME**, and Shared Card Artwork global sync.
- **Global Systems, Security, Cosmetics, Multiplayer Hub, Preservation, NPC Portraits & Full Audit Repairs (`TEST Z1`–`TEST Z18`, 19 tests)**:
  - **TEST Z1–Z7**: Unlockable global playmats, World Map integration, authoritative Lane 1–3 alignment, Project Preservation checkpoints, Pre-publish CSRF/CSWSH & cookie hardening, Cosmetic Display Audit, and Multiplayer Hub Expansion (Ranked ELO, Custom Rooms, Spectator, Tournaments).
  - **TEST Z8–Z12**: Card Library Preservation (streaming ZIP backup, Zip-Slip blocking, safe restore), Card Artwork Recovery (PC folder/ZIP + PonyRec + Kayou Wiki), Share Links, Seven Character Card Sleeves, and Private Match Invite Links.
  - **TEST Z13–Z17**: Ch.1–Ch.5 Storyline Audit & 24h Rolling Daily NPC Refresh, Mirrored NPC Battlefield Lanes (deterministic Expert AI check), Share-Link Published Artwork visibility, Main Six Manes & Tails (`6+6`), and all 18 Imported NPC Avatar Portraits (`24/24` complete).
  - **TEST Z18 (Newly Added)**: Verifies `getCloudSyncStatus` across `local`/`server`/`firebase`/`dual`, `changeUserPasswordByToken` password rules + full multi-session revocation, live `POST /api/auth/login` malformed JSON safe `400` JSON response, live `POST /api/auth/change-password` cookie rotation & secondary session invalidation, and `HttpOnly` `loe_dev_session` cookie lifecycle (`claim` -> `status` -> `logout`).
