# Backend Status Report — Legends of Equestria

This report documents the live Express + WebSocket backend (`server.ts`), persistent storage engines (`src/server/`), and Firebase Authentication / Cloud Firestore backend (`firebase-applet-config.json`, `src/firebase/FirebaseContext.tsx`, `firestore.rules`).

## 1. Architecture Overview

| Layer | Implementation | Storage / Transport | Status |
|---|---|---|---|
| **HTTP API & SPA Server** | Express 4 (`server.ts`, Port `3000`) | JSON REST + Vite middleware (dev) / `dist/` static (prod) | `VERIFIED` |
| **Real-Time Multiplayer** | `ws` WebSocket Server (`/ws/multiplayer`) | Authoritative in-memory match state + cryptographic reconnect tokens | `VERIFIED` |
| **Express Account & Social Store** | `src/server/accountStore.ts` | Atomic JSON persistence in `LOE_DATA_DIR` (default `.data/`) | `VERIFIED` |
| **Firebase Auth & Cloud Firestore** | `src/firebase/FirebaseContext.tsx`, `firestore.rules` | Firebase Project `legends-of-equestria-mlp`, DB `ai-studio-legendsofequestr-2df9c420-60fc-4c05-bdbc-daac7eae461a` | `VERIFIED` |
| **Developer CMS & Card Preservation** | `src/server/devCentreStore.ts`, `cardLibraryStore.ts` | `LOE_DATA_DIR/cms/` + streaming ZIP backup/restore | `VERIFIED` |
| **External Card Artwork Sources** | `src/server/externalCardSources.ts` | Live PonyRec search (robots.txt-compliant + SSRF allowlist); Kayou Wiki honest `bot_protection_403` fallback | `VERIFIED` |
| **Permanent Cloud Object Storage** | `src/server/cardLibraryStorage.ts` | Local disk active (`local_disk_only`); Firebase Storage bucket optional | `REQUIRES CONFIGURATION` |
| **Transactional Email (Password Reset)** | Not configured | No SMTP / email provider configured for Express local accounts | `REQUIRES CONFIGURATION` |

---

## 2. Express HTTP API Endpoint Inventory

### Health & Public Content
- `GET /api/health` — Returns `{ ok, version, cardsLoaded: 1022, activeRooms, queueSize }`. (`VERIFIED`)
- `GET /api/announcements` — Active public playtest announcements. (`VERIFIED`)
- `GET /api/config/card-overrides` — Published card rule/stat overrides (`Cache-Control: no-cache`). (`VERIFIED`)
- `GET /api/content/cms-bundle` — Public published CMS bundle (only published items; drafts isolated). (`VERIFIED`)
- `GET /api/content/card-artwork` — Public shared card artwork map (published only). (`VERIFIED`)
- `GET /api/content/card-library/registry` — Unified central card image registry hydrated on startup. (`VERIFIED`)
- `GET /api/content/assets/:assetId` — Public delivery of published CMS assets with immutable versioned caching. (`VERIFIED`)
- `GET /api/multiplayer/room/:code` — Rate-limited room metadata lookup for share links. (`VERIFIED`)
- `GET /api/multiplayer/leaderboard` — Public competitive season ELO rankings. (`VERIFIED`)
- `GET /api/multiplayer/live-matches` — Active spectatable public matches. (`VERIFIED`)
- `GET /api/multiplayer/tournaments` — Online Harmony Cup tournament schedules and brackets. (`VERIFIED`)

### Player Authentication & Account Management
- `GET /api/auth/me` — Hydrates signed-in Express session from `HttpOnly` `loe_session` cookie or Bearer token; returns `{ authenticated, user, save }`. (`VERIFIED`)
- `POST /api/auth/register` — Rate-limited registration with `scrypt` password hashing (16-byte random salt), sets `HttpOnly` `loe_session` cookie. (`VERIFIED`)
- `POST /api/auth/login` — Rate-limited login with constant-time `timingSafeEqual`, sets `HttpOnly` `loe_session` cookie. (`VERIFIED`)
- `POST /api/auth/logout` — Revokes active session token, clears `loe_session` cookie, and unbinds active WebSocket session. (`VERIFIED`)
- `POST /api/auth/change-password` — **Newly Added & Verified**: Rate-limited authenticated password change verifying current password, enforcing length (`6–128`) and change requirement, rotating the active session cookie, and revoking **all** prior sessions and other active WebSocket bindings for that user. (`REPAIRED`)
- `PATCH /api/account/profile` — Updates Express account display name. (`VERIFIED`)
- `PUT /api/account/save` — Authoritative save persistence with optimistic concurrency (`409` on stale version) and sanitization. (`VERIFIED`)
- `POST /api/account/reward-action` — Server-authoritative idempotent reward claims (quests, POIs, dialogues, daily tasks, tournaments). (`VERIFIED`)
- `POST /api/account/daily-sync` — Authoritative rolling 24-hour daily task & NPC refresh sync. (`VERIFIED`)

### Social, Friends, Chat & Playtest Reporting
- `GET /api/social/overview`, `POST /api/social/friend-request`, `POST /api/social/friend-respond`, `POST /api/social/friend-remove`, `POST /api/social/friend-favorite`, `PATCH /api/social/privacy` — Authenticated friends, favorites, and privacy controls. (`VERIFIED`)
- `GET /api/chat/lobby`, `POST /api/chat/lobby`, `POST /api/chat/block`, `POST /api/chat/unblock`, `POST /api/chat/report` — Rate-limited 280-char chat with server-verified display names, blocking, and private reporting. (`VERIFIED`)
- `POST /api/playtest/report` — Rate-limited bug report & feedback submission stored in isolated server storage. (`VERIFIED`)

### Developer Control Centre (`/api/dev/*`)
- All `/api/dev/*` endpoints (except `/api/dev/auth/status`, `/api/dev/auth/claim`, and `/api/dev/auth/login`) enforce `requireDevAdmin(req, res)` returning `401` to unauthenticated callers. (`VERIFIED`)
- **Newly Hardened**: `/api/dev/auth/claim` and `/api/dev/auth/login` now set an `HttpOnly` `loe_dev_session` cookie scoped to `Path=/api/dev` (`Max-Age=14400`, `SameSite=None; Secure; Partitioned` over HTTPS / `SameSite=Lax` over HTTP), accepted alongside `X-Dev-Token` and cleared on `/api/dev/auth/logout`. (`REPAIRED`)
- Covers CMS publishing, card artwork upload/overrides, Card Library Preservation (inventory, verification, streaming ZIP backup, safe restore, storage migration status), Card Artwork Recovery (PC folder/ZIP chunks, PonyRec search, Kayou Wiki links), Multiplayer Admin, Character Sleeves Admin, and Project Preservation checkpoints. (`VERIFIED`)

### Global Error Handling & API 404
- Unknown `/api/*` paths return HTTP `404` JSON (`{ "error": "API endpoint not found." }`). (`VERIFIED`)
- **Newly Added**: Dedicated 4-argument Express error-handling middleware catches malformed JSON (`400`), oversized request bodies (`413`), and unexpected `/api/*` exceptions (`500`) and always returns clean JSON without leaking stack traces, `SyntaxError` internals, or filesystem paths. (`REPAIRED`)

---

## 3. WebSocket Multiplayer (`/ws/multiplayer`)

- **Origin Verification**: Rejects cross-site browser upgrade requests with HTTP `403 Forbidden`. (`VERIFIED`)
- **Session Binding**: Authenticates via `AUTH_SESSION { useCookie: true }` using the `HttpOnly` `loe_session` cookie (or explicit token), binding server-verified user identity and display name. (`VERIFIED`)
- **Authoritative Match Engine**: Runs official Kayou MLP TCG Comprehensive Rules v1.3.0 server-side, redacts hidden opponent zones (`redactStateForPlayer` / `redactStateForSpectator`), rejects spoofed seat actions (`PLAYER_MISMATCH`), and uses 144-bit cryptographic reconnect tokens (`crypto.randomBytes(18)`). (`VERIFIED`)
- **Supported Flows**: Casual & Ranked ELO matchmaking, Custom Rooms (with scrypt-hashed optional passwords), Read-Only Spectator Mode, Rematches, Online Harmony Cup Tournaments, Disconnect Grace recovery, and Presence/Invites. (`VERIFIED`)

---

## 4. Firebase Authentication & Cloud Firestore Backend

- **Configuration**: `firebase-applet-config.json` provisioned for project `legends-of-equestria-mlp` and named Firestore database `ai-studio-legendsofequestr-2df9c420-60fc-4c05-bdbc-daac7eae461a`. (`VERIFIED`)
- **Sign-In Provider**: Google Sign-In via Firebase Auth (`signInWithPopup` with automatic fallback to `signInWithRedirect` when popups are blocked). (`VERIFIED`)
- **Firestore Collections & Security Rules (`firestore.rules`)**:
  - `/users/{userId}` — Owner read/create/update (no PII email stored publicly; immutable `role` / `uid` / `createdAt`; admin read/write support).
  - `/users/{userId}/private/account` — Strictly owner/admin only (stores verified email and account metadata).
  - `/users/{userId}/saves/primary` — Strictly owner/admin only (validates save schema, `uid == userId`, `version` integer, `updatedAt` number, `saveData` map `<= 80` keys — current `PlayerSaveState` has `58` keys).
  - Default deny (`match /{document=**}`) for all other paths.
- **Rules Verification**: Passed `npx eslint firestore.rules` (`0` errors) and `npx tsx firestore.rules.test.ts` (all 12 blueprint & security invariant checks passed). (`VERIFIED`)
- **Cloud Save Sync Hardening (Repaired)**:
  - `FirebaseContext.tsx` now tracks `initialCloudHydrationDone` per signed-in UID so the app waits for the first Firestore snapshot check before enabling automatic cloud pushes — preventing a fresh starter save from ever overwriting a returning Google player's existing cloud save.
  - Google-signed-in players now cache locally under an isolated `fb_${uid}` key instead of overwriting Guest `localStorage`, preventing cross-account data bleed on sign-out.
  - Manual **Sync to Cloud Now** in Profile & Settings syncs both Express Account (`authUser`) and Firebase Cloud (`firebaseUser`, forced push).

---

## 5. Persistence & Configuration Requirements for Production

| Requirement | Current Dev State | Production Action Required |
|---|---|---|
| `DEV_ADMIN_PASSCODE` | Unset (first-run claim enabled for local dev) | Set a strong 12+ character secret in hosting env vars to lock first-run claim (`REQUIRES CONFIGURATION`) |
| `LOE_DATA_DIR` | Defaults to `.data/` inside container | Mount persistent storage volume at `LOE_DATA_DIR` (`REQUIRES CONFIGURATION`) |
| `FIREBASE_STORAGE_BUCKET` + credentials | Unset (`local_disk_only`) | Optional: configure to enable permanent server-side cloud artwork migration (`REQUIRES CONFIGURATION`) |
| SMTP / Email Provider | Not configured | Optional: configure if email-based password reset is desired for local Equestria accounts (`REQUIRES CONFIGURATION`) |
| Single-Instance WS Scaling | Local single Node process | Configure `--max-instances=1`, session affinity, and `--timeout=3600` on Cloud Run (`REQUIRES CONFIGURATION`) |
