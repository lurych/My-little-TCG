# Technical Architecture

## Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite 8, Lucide Icons
- **Backend / Multiplayer**: Express 4 + `ws` WebSocket server (`server.ts`) running on port `3000`
- **Audio**: Procedural Web Audio API SFX & per-location ambient harmony chords (`src/audio/soundEngine.ts`)
- **PWA**: `vite-plugin-pwa` with precached official card JSON & local assets (`vite.config.ts`)

## Directory Structure
- `src/types/` — Strongly typed card (`card.ts`), match state (`game.ts`), and RPG save (`rpg.ts`) schemas
- `src/data/` — Official Kayou database loader (`cardDatabase.ts`), 8 starter/boss decks (`starterDecks.ts`), pack catalog (`packOpener.ts`), 11 locations (`equestriaLocations.ts`), 12 NPCs (`npcs.ts`), 5 chapters / 13 quests / 6 achievements (`storyCampaign.ts`)
- `src/engine/` — Pure, Node-compatible TCG rules engine (`deckValidation.ts`, `effectResolver.ts`, `gameEngine.ts`, `aiOpponent.ts`) shared identically between browser client, test suite, and authoritative multiplayer server
- `src/game/` — RPG progression manager (`progressionManager.ts`)
- `src/storage/` — Versioned `localStorage` persistence with automatic corrupt-save backup & migration (`saveManager.ts`)
- `src/multiplayer/` — Auto-reconnecting WebSocket client (`wsClient.ts`)
- `src/screens/` & `src/components/` — Mobile-first responsive UI screens and shared SVG/card components
- `server.ts` — Serves Vite dev middleware (or `dist/` in production), `/api/health`, `/api/content/*`, `/api/multiplayer/*`, `/api/dev/*`, and authoritative `/ws/multiplayer` rooms with `redactStateForPlayer`.

## Card Library Preservation, Backup, Restore & Permanent Storage Architecture
- **Type Schemas (`src/types/cardLibraryPreservation.ts`)**: Strongly typed contracts for unified inventory records, verification reports, streaming backup jobs & history, multi-part ZIP archives, restore previews & execution reports, permanent storage status, 10-step migration jobs, and the Central Card Image Registry payload.
- **Storage & Cloud Adapter (`src/server/cardLibraryStorage.ts`)**:
  - Real magic-byte inspection (`PNG`, `JPEG`, `WebP`, `GIF`; rejects non-images and SVG) with binary header dimension parsing and SHA-256 digest calculation.
  - Honest permanent storage status inspector (`getPermanentStorageStatus`) checking `LOE_DATA_DIR` mount configuration and server-side Firebase/Cloud Storage configuration (`LOE_STORAGE_PROVIDER`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_PREFIX`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `GOOGLE_APPLICATION_CREDENTIALS`).
  - Real server-side Firebase/GCS JSON API v1 upload, SHA-256 download verification, and retrieval adapter using Service Account RS256 JWT or Cloud Run ADC metadata tokens — zero cloud secrets ever exposed to frontend bundles.
- **Preservation, Streaming Backup & Safe Restore Engine (`src/server/cardLibraryPreservationStore.ts`)**:
  - **Unified Inventory & Verification**: Scans all 1,022 cards against `LOE_DATA_DIR/cms/published.json`, `draft.json`, `assets-index.json`, `cms/assets/`, and all 42 Built-In Official Scans in `public/assets/aistudio/`, flagging missing, broken, checksum-mismatched, duplicate SHA-256, and unregistered disk files without ever auto-deleting.
  - **Streaming ZIP Packaging (`archiver` `ZipArchive` + `AdmZip`)**: Streams Single Complete ZIP or Multi-Part Split ZIP archives to atomic `.tmp` files with live progress tracking and safe cancel, then re-opens every generated archive with `AdmZip` to verify required manifests, import history, checksum maps, and exact byte sizes before marking completed.
  - **Safe Restore**: Streams uploaded ZIPs directly to disk (1 GB cap), enforces ZIP magic bytes, Zip-Slip path containment, magic-byte image inspection, and SHA-256 verification, previews conflicts before mutation, **mandates a verified pre-restore safety backup** (aborting on failure), writes restored files atomically, and runs post-restore verification.
  - **10-Step Controlled Storage Migration**: Executes mandatory pre-migration backup, discovery, destination validation, copy-without-delete upload, SHA-256 & retrieval verification, registry ledger persistence, and rollback plan generation.
- **HTTP Endpoints (`server.ts`)**:
  - Public: `GET /api/content/card-library/registry` (hydrates `cardArtworkManifest.ts` on app startup).
  - Developer-authenticated (`requireDevSession` / `verifyDevToken`): `GET /api/dev/card-library/inventory`, `POST /api/dev/card-library/verify`, `GET /api/dev/card-library/manifest-export`, `GET /api/dev/card-library/backups`, `POST /api/dev/card-library/backups/start`, `GET /api/dev/card-library/backups/jobs/:jobId`, `POST /api/dev/card-library/backups/jobs/:jobId/cancel`, `GET /api/dev/card-library/backups/:backupId/download`, `POST /api/dev/card-library/restore/preview`, `POST /api/dev/card-library/restore/execute`, `GET /api/dev/card-library/storage/status`, `POST /api/dev/card-library/storage/migrate`, `PUT /api/dev/card-library/mappings/:cardId`.
- **Developer UI (`src/components/dev/DevCardLibraryPreservationPanel.tsx`)**: Mounted inside both **Card Database & Importer → Card Library Backup & Storage** and **Config Backups & Restore** (`src/dev/devApiClient.ts`).

## Card Artwork Recovery, PC Library Restoration & In-Game Integration Architecture
- **Type Schemas (`src/types/cardArtworkRecovery.ts`)**: Typed contracts for full-database recovery audits, resumable PC sessions, external source candidates, side-by-side review items, pausable bulk recovery jobs, 12-step verified import results, source attribution records, and in-game artwork verification reports.
- **External Sources Adapter (`src/server/externalCardSources.ts`)**:
  - Strict SSRF-allowlisted HTTPS fetcher (`ALLOWED_RECOVERY_HOSTS` only; blocks raw IPs, localhost, non-HTTPS, disallowed redirects, and oversized/non-image payloads via 10s timeout, 10 MB limit, and magic-byte header validation).
  - **PonyRec** live adapter queries only robots.txt-compliant `/cards?q=...` (explicitly rejecting `/cards/search`), parses Inertia page payloads, and scores matches across the 5-level priority hierarchy (exact card number → set+number → exact name+set → fuzzy name+rarity/variant → manual review).
  - **My Little Pony Kayou Wiki** adapter queries the MediaWiki API with honest detection of Miraheze HTTP 403 anti-bot checks, returning direct Wiki card/search URLs for manual browser verification and attributed upload.
- **Attribution Ledger (`src/server/cardArtworkAttributionStore.ts`)**: Persistent `LOE_DATA_DIR/card-library-recovery/attribution-records.json` ledger merged into `buildCentralCardImageRegistryPayload()` (exposing `originCounts` across all 6 artwork origins) and packaged into/restored from Card Library Backup ZIPs (`manifests/recovery_attribution_records.json`).
- **Recovery & Verification Engine (`src/server/cardArtworkRecoveryStore.ts`)**:
  - Full 1,022-card audit across all storage locations, resumable chunked PC folder/file/ZIP staging with raw `rawEntryName` + `entryName` Zip-Slip rejection, manual mapping correction, mandatory pre-import safety backups for multi-card imports, 12-step `importApprovedCardArtwork` (confirming disk/storage write, SHA-256, Central Registry update, live asset endpoint verification, and unrelated-card integrity), pausable bulk recovery jobs, and `verifyInGameCardArtwork` + non-destructive `repairBrokenInGameArtworkReferences`.
- **HTTP Endpoints & UI (`server.ts`, `src/components/dev/DevCardArtworkRecoveryPanel.tsx`)**: 22 dev-authenticated `/api/dev/card-recovery/*` routes mounted with `requireDevSession` / `verifyDevToken`, rate limiters, and `X-Content-Type-Options: nosniff`; live client refresh via `App.tsx` (`clearAllFailedImageUrls` + published CMS & Central Registry reload + `cmsRevision` bump) so recovered artwork renders immediately across all screens.

