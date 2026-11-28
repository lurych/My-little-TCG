# Feature Implementation Status

Status Legend:
- **VERIFIED**: Inspected and validated via automated tests and/or live runtime checks.
- **REPAIRED**: Defect identified during the full audit, fixed directly in code, and re-verified.
- **PARTIALLY VERIFIED**: Working core functionality with known environment or external-service limitations.
- **REQUIRES CONFIGURATION**: Implementation exists or is documented, but requires external credentials/infrastructure to activate.

| Feature Area | Status | Notes |
|---|---|---|
| Official Kayou Card Catalog (1,022 cards, 7 sets) | `VERIFIED` | Loaded & indexed in `src/data/cards/cardDatabase.ts`; verified via `GET /api/health` (`cardsLoaded: 1022`) and test suite |
| Official Card Scan Importer (Single & Bulk) & Shared CMS Artwork | `VERIFIED` | Bulk importer (`bulkArtworkImporter.ts`) + global CMS publishing (`/api/dev/card-artwork/upload`, **IMPORT TO GAME**) + **42 / 42** Built-In Official Scans verified on disk |
| Unified Central Card Image Registry & Load-Failure Tracking | `VERIFIED` | Public `GET /api/content/card-library/registry` hydrated on startup (`cardArtworkManifest.ts`, `imageAssetCache.ts`, `App.tsx`) with graceful fallback |
| Complete Card Library Inventory, Backup & Safe Restore | `VERIFIED` | Streaming Single & Multi-Part ZIP backup (`archiver`), post-generation `AdmZip` verification, Zip-Slip/magic-byte/SHA-256 restore, and mapping correction (`DevCardLibraryPreservationPanel.tsx`) |
| Permanent Cloud Object Storage (Card Artwork Migration) | `REQUIRES CONFIGURATION` | Honest server-side `firebase_storage` adapter (`cardLibraryStorage.ts`) + 10-step migration engine ready; honestly reports `local_disk_only` until `FIREBASE_STORAGE_BUCKET` and server credentials are configured in `.env` |
| Complete Card Artwork Recovery (PC / PonyRec / Kayou Wiki) | `VERIFIED` | Multi-chunk PC folder/ZIP upload, robots.txt-compliant live PonyRec search + SSRF allowlist, honest Kayou Wiki `bot_protection_403` fallback with direct links & attributed upload |
| Dual Authentication: Express Local Accounts | `REPAIRED` | Register, Sign-In, Sign-Out, Display Name update, **Change Password with full session rotation (`POST /api/auth/change-password`)**, `HttpOnly` `loe_session` cookie, and rate limiting. Local-account email password reset marked `REQUIRES CONFIGURATION` (no SMTP configured; honestly disclosed in UI) |
| Dual Authentication: Firebase Google Sign-In & Cloud Firestore Sync | `REPAIRED` | Provisioned on Firebase project `legends-of-equestria-mlp` (`ai-studio-legendsofequestr-2df9c420-60fc-4c05-bdbc-daac7eae461a`). Repaired Google identity display across Title, Sidebar, Mobile Bar, and Profile Settings; fixed returning-user cloud save overwrite race (`initialCloudHydrationDone`); isolated Google local cache (`fb_${uid}`); wired manual Cloud Sync button |
| Deck Legality Validator & Analyzer | `VERIFIED` | Enforces 1+50+15+4, Story Stage I–IV & unique subtitle matching (`102.1.3`), 4-copy `printedNumber` limit, Everyday Scene exemption |
| Kayou TCG Rules Engine (v1.3.0 Audited) | `VERIFIED` | Cryptographic RNG, 7-step setup, sequential Mulligan + `bottomOrder`, Turns 1–2 Contact skip, Upkeep Rival-first `<Present>`, Inspo Boost priority, 1-Item replacement, End Phase 10-card limit, empty-deck loss, Stage IV win, authoritative Lane 1–3 alignment |
| Interactive 8-Lesson Tutorial | `VERIFIED` | Engine-backed guided lessons using the player's actual deck, Turn 1–2 rules, Scene Harmony, Item limit, and Contact |
| AI Opponents (4 Difficulties, 5 Personalities) | `VERIFIED` | Legal-action scoring including `UNWRAP_PRESENT_START`, sequential Mulligan, and headless simulation |
| Pony Creator, 6-Layer Cosmetics, Playmats, Sleeves & Binder Cover | `VERIFIED` | 163+ cosmetics across avatar slots (including Mane Six hairstyles), 13 unlockable global playmats, 16+ card sleeves, Saved Outfits, and updated custom Collection Binder cover art |
| Equestria World Map, Exploration & Animated Pony Travel | `VERIFIED` | Cleaned-up compact map labels, redesigned location & quest markers, compact detail panel, and smooth Framer Motion pony avatar travel animation along map paths (`WorldExploreScreen.tsx`) |
| Characters, Dialogue, Companions & 24/24 NPC Avatars | `VERIFIED` | All 24 NPCs with matched, responsively framed portrait avatars (`public/assets/npcs/`), Friendship Lv.1–10, and server-authoritative idempotent dialogue/POI claims |
| Campaign, Quests, Daily Tasks & Achievements | `VERIFIED` | 5 chapters, Story/Normal/Hard/Expert difficulty, 33 quests, rolling 24h Daily Tasks & NPC interactions, Story & Multiplayer achievements |
| Complete Multiplayer Hub (Ranked, Custom Rooms, Spectator, Tournaments) | `VERIFIED` | Express + `ws` (`/ws/multiplayer`), Casual & Ranked ELO matchmaking, Seasons, Custom Rooms with hashed passwords, Read-Only Spectator Mode, Online Tournaments, Rematches, Friends/Favourites/Presence, Disconnect Grace recovery |
| Developer Control Centre & Project Preservation | `REPAIRED` | All `/api/dev/*` routes strictly authenticated; added `HttpOnly` `loe_dev_session` cookie; Git + SHA-256 checkpoints & safe restore |
| Public Playtest Hub, Error Handling & Security Hardening | `REPAIRED` | `Open Playtest v0.9.0`, Announcements, Bug Report / Diagnostics modal, CSRF/CSWSH & rate limits, and clean JSON API error middleware (no stack-trace leaks) |
| Mysteries of Equestria Hub (`?`), Clues & Hidden Secret Paths | `VERIFIED` | Interactive 5-chapter Mystery & Adventure Hub on the `?` crossroads marker, 12 persistent clue chains, 6 hidden map paths revealed subtly only upon discovery, and Explorer's Journal tracking |
| Gated Main Story Progression & Region Completion Trackers | `VERIFIED` | Structured region & location prerequisites enforced across map travel, campaign duels, and story unlocks (`storyProgressionGates.ts`), plus compact Region Completion Trackers with one-time Region Mastery rewards across all 5 regions |
| Optional Secret Battles (Bits Stakes & 5-Pack Victory Bounties) | `VERIFIED` | 6 tiered Secret Challenge guardians piloting legal Kayou decks in the real rules engine; server-authoritative Harmony Bits stake escrow & idempotent settlement awarding exact 5 Booster Packs on first-clear victory (`TEST Z20`) |
| PWA Installability & Offline Support | `VERIFIED` | `vite-plugin-pwa` manifest, icons, service worker precaching, offline indicator, and Guest Mode offline play |
