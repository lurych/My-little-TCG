# Full-Stack Backend, Authentication & Functionality Audit Report — Legends of Equestria

## 1. Executive Summary

A complete code-level and runtime audit was performed across the **Legends of Equestria** frontend, Express + WebSocket backend (`server.ts`, `src/server/*`), dual authentication architecture (Express local accounts + Firebase Google Sign-In), Cloud Firestore persistence (`firestore.rules`, `src/firebase/FirebaseContext.tsx`), save-sync pipeline, multiplayer engine, gameplay/UI systems, security posture, and deployment readiness.

- **Build & Type Check**: `npm run build` (`compile_applet`) and `npm run lint` (`tsc --noEmit`) both pass with **0 errors**.
- **Automated Regression & E2E Suite**: **96 / 96 tests passed** (`npm test`), including the newly added `TEST Z18` covering every backend & auth repair and a determinism fix for `TEST Z14`.
- **Cloud Firestore Rules & Blueprint Checks**: `npx eslint firestore.rules` (**0 errors**) and `npx tsx firestore.rules.test.ts` (**12/12 invariants passed**).
- **Live Server Probes (`http://127.0.0.1:3000`)**: Health check (`1,022` cards), malformed JSON `400` JSON handling, unauthenticated `401` guards, cross-origin CSRF `403` rejection, and `/api/*` `404` JSON all verified live.
- **Preservation Guarantee**: All `1,022` official Kayou cards, `42` built-in scans, `24/24` NPC portrait avatars, custom binder cover, world map with Framer Motion pony travel, quests, cosmetics, and existing player save schema were preserved untouched.

---

## 2. System-by-System Audit Status Matrix

| System / Area | Audit Result | Key Findings & Actions |
|---|---|---|
| **Frontend Routing, Forms & Navigation** | `VERIFIED` | Zero dead links (`href="#"`), zero `alert()`/`confirm()`, zero empty handlers, zero DOM injection sinks (`dangerouslySetInnerHTML`/`innerHTML`/`eval`). |
| **Express Local Account Auth (`server.ts`, `accountStore.ts`)** | `REPAIRED` | Registration, login, logout, `scrypt` hashing, `HttpOnly` `loe_session` cookie, rate limiting, and display name updates verified. Added **Change Password** (`POST /api/auth/change-password`) with full multi-session revocation and cookie rotation. |
| **Firebase Google Sign-In & Cloud Firestore Sync** | `REPAIRED` | Provisioned on project `legends-of-equestria-mlp` (`ai-studio-legendsofequestr-2df9c420-60fc-4c05-bdbc-daac7eae461a`). Repaired invisible Google account state across Title, Sidebar, Mobile Bar, and Profile Settings; fixed returning-user cloud overwrite race via `initialCloudHydrationDone`; isolated Google local cache (`fb_${uid}`) from Guest `localStorage`; wired manual Cloud Sync to push both Express & Firestore. |
| **Forgot Password / Account Recovery** | `PARTIALLY VERIFIED` | Added honest **Forgot password?** panel in `AuthModal.tsx` linking Google accounts to Google Account Recovery and directing signed-in local accounts to Profile & Settings password change. Server-side email password reset for local accounts is `REQUIRES CONFIGURATION` (no SMTP provider configured). |
| **Express API Error Handling & Hygiene** | `REPAIRED` | Eliminated HTML stack-trace / file-path leak on malformed JSON by adding a 4-argument JSON error middleware (`400`/`413`/`500`). |
| **Developer Control Centre (`/api/dev/*`)** | `REPAIRED` | Audited all `/api/dev/*` endpoints (`0` unguarded routes). Added `HttpOnly` `loe_dev_session` cookie scoped to `Path=/api/dev` alongside `X-Dev-Token`. |
| **Real-Time Multiplayer (`/ws/multiplayer`)** | `VERIFIED` | Authoritative Kayou v1.3.0 engine, CSWSH `Origin` checks (`403`), seat-spoof rejection (`PLAYER_MISMATCH`), 144-bit cryptographic reconnect tokens, Ranked ELO, Custom Rooms, Read-Only Spectator, Online Tournaments, and Disconnect Grace recovery verified. |
| **World Map, NPCs, Binder & Gameplay Systems** | `VERIFIED` | 1,022 cards, 24/24 matched NPC portraits, custom binder cover, cleaned-up World Map with Framer Motion travel, 33 quests, 163+ cosmetics, and mirrored NPC battle lanes verified. Fixed 15% non-deterministic AI flake in `TEST Z14`. |
| **Cloud Storage Migration & Production Env** | `REQUIRES CONFIGURATION` | `DEV_ADMIN_PASSCODE`, persistent `LOE_DATA_DIR`, optional `FIREBASE_STORAGE_BUCKET`, optional SMTP email provider, and Firebase Console Authorized Domains must be configured in production hosting. |
| **Dependencies (`bun audit`)** | `PARTIALLY VERIFIED` | 4 transitive advisories (`@grpc/grpc-js@1.9.16` via `firebase` > `@firebase/firestore`, `glob`/`minimatch` via build/archive tools); not reachable through app HTTP routes or browser WebChannel transport. |

---

## 3. Summary of Repairs Applied (Details in `REPAIR_LOG.md`)
1. Added JSON-safe 4-argument Express error middleware in `server.ts` (eliminates stack-trace & path leaks on malformed JSON / oversized payloads).
2. Implemented `changeUserPasswordByToken` (`src/server/accountStore.ts`), `POST /api/auth/change-password` (`server.ts`), `changeAccountPassword` (`src/auth/authClient.ts`), and the in-app **Change Password** form (`ProfileSettingsScreen.tsx`, `App.tsx`) with full session rotation and WebSocket unbinding.
3. Hardened `AuthModal.tsx` with honest **Forgot password?** recovery guidance, fixed `keepGuestProgress` leak on Sign-In tab Google Sign-In, unified busy locks, `Escape` key closing, password visibility toggle, and identifier whitespace validation.
4. Eliminated returning Google user cloud-save overwrite race (`initialCloudHydrationDone` in `FirebaseContext.tsx` & `App.tsx`), isolated Google local cache (`fb_${uid}`) from Guest `localStorage`, and wired manual Cloud Sync for both Express and Firestore.
5. Surfaced active Google Cloud Account status and controls across `TitleScreen.tsx`, Desktop Sidebar, Mobile Top Bar, `ProfileSettingsScreen.tsx`, and `getCloudSyncStatus()` (`saveManager.ts`), and fixed stale `displayNameDraft` state.
6. Added `HttpOnly` `loe_dev_session` cookie (`Path=/api/dev`) in `server.ts` for Developer Mode sessions.
7. Fixed a 15% non-deterministic test flake in `TEST Z14` (`aiDifficulty = 'Expert'`) and added comprehensive regression suite `TEST Z18` in `src/tests/runAllTests.ts`.

---

## 4. Companion Audit Documentation
- `/REPAIR_LOG.md` — Root causes, exact modified files, and verification proof for every fix.
- `/TEST_RESULTS.md` — Full `96/96` automated test, Firestore rules, lint/build, and live HTTP probe results.
- `/BACKEND_STATUS.md` — Complete Express API, WebSocket, and Firebase/Firestore backend inventory.
- `/SECURITY_AUDIT.md` — Security controls, PoC verification, `bun audit` assessment, and launch checklist.
- `/FEATURE_STATUS.md` — Honest feature-by-feature status table (`VERIFIED`, `REPAIRED`, `REQUIRES CONFIGURATION`).
- `/DEPLOYMENT_GUIDE.md` — Step-by-step production deployment, Firebase domain setup, and Cloud Run scaling guide.
- `/KNOWN_ISSUES.md` — Honest list of unconfigured optional services, hosting requirements, and known caveats.
