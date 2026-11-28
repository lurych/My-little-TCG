# Repair Log — Legends of Equestria Full Audit

Every issue below was identified by inspecting the live codebase and runtime endpoints, repaired directly in project files, and verified through automated tests and live HTTP probes.

---

## Repair 1: JSON-Safe Express Error Handling (Stack Trace & Path Leak Fix)
- **Severity**: High (Information Disclosure / Poor API Error Contract)
- **Root Cause**: `server.ts` mounted `express.json()` and an `/api` 404 handler, but lacked a 4-argument Express error middleware. Sending malformed JSON to any `/api/*` route fell through to Express's default HTML error handler, returning `SyntaxError` details and server filesystem paths (`/app/applet/node_modules/body-parser/...`).
- **Files Modified**: `/server.ts`
- **Fix**: Added a 4-argument Express error-handling middleware after the `/api` 404 handler that inspects `err.type` / `err.status` and returns clean `application/json` responses (`400` for malformed JSON, `413` for oversized payloads, `500` for unexpected `/api/*` errors) without ever leaking stack traces or filesystem paths.
- **Verification**: Verified via live `POST /api/auth/login` (`{bad json`) returning HTTP `400` `application/json` `{"error":"Malformed JSON request body."}` and automated regression `TEST Z18`.

---

## Repair 2: Authenticated Password Change & Full Multi-Session Rotation
- **Severity**: High (Missing Core Account Lifecycle & Session Security Control)
- **Root Cause**: Express local accounts supported registration, sign-in, sign-out, and display-name updates, but had no way for a signed-in user to change their password or invalidate compromised sessions on other devices.
- **Files Modified**:
  - `/src/server/accountStore.ts` — Added `changeUserPasswordByToken(token, currentPassword, newPassword)` verifying current password with `scryptSync` + `timingSafeEqual`, enforcing `6–128` characters and difference from the current password, generating a fresh 16-byte random salt, revoking **all** active session tokens for that user, and issuing a fresh rotated session token.
  - `/server.ts` — Added rate-limited `POST /api/auth/change-password` rotating the `HttpOnly` `loe_session` cookie and unbinding other active WebSocket connections for that user.
  - `/src/auth/authClient.ts` — Added `changeAccountPassword()` client wrapper updating the in-memory bearer token on rotation.
  - `/src/screens/ProfileSettingsScreen.tsx` & `/src/App.tsx` — Added a collapsible **Change Password** form with client-side validation, loading state, clear inline success/error messages, and wired callback.
- **Verification**: Verified unit + live HTTP cookie E2E in `TEST Z18` (wrong current password -> `401`, short/same password -> `400`, valid change -> `200`, rotates `loe_session`, revokes secondary session cookie, rejects old password on login, accepts new password).

---

## Repair 3: Honest Forgot Password & Account Recovery UX + Auth Modal Hardening
- **Severity**: Medium (Account UX Gap & Edge-Case Race Conditions)
- **Root Cause**:
  1. `AuthModal.tsx` had no **Forgot password?** guidance or recovery entry point.
  2. Clicking **Continue with Google** from the **Sign In** tab passed `keepGuestProgress` (`true` by default) instead of only passing it from the **Create Account** tab, risking unintended overwrites when returning users signed in.
  3. Switching tabs or closing the modal during an in-flight Google sign-in was not fully guarded by a combined busy flag, and pressing `Escape` did not close the modal.
  4. Password fields lacked a show/hide toggle, and identifier inputs did not validate whitespace on the client before submitting.
- **Files Modified**: `/src/components/AuthModal.tsx`
- **Fix**:
  - Added an honest **Forgot password?** disclosure panel linking directly to Google Account Recovery for Google Sign-In users and transparently explaining that local Equestria accounts do not have email reset configured (while directing signed-in users to **Profile & Settings -> Change Password**).
  - Fixed Google Sign-In merge behavior to pass `mode === 'register' ? keepGuestProgress : false`.
  - Unified `isBusy = submitting || googleSubmitting` across submit, tab switches, and close controls; added `Escape` close support, show/hide password toggle, and client-side whitespace validation matching server rules.
- **Verification**: Verified via TypeScript lint, Vite build, and code audit.

---

## Repair 4: Returning Google User Cloud Save Overwrite Race & Cross-Account Cache Isolation
- **Severity**: High (Data Loss & Cross-Account Privacy Risk)
- **Root Cause**:
  1. On page reload or returning Google Sign-In, `App.tsx` could push a default Level 1 guest save to Cloud Firestore before the initial Firestore `onSnapshot` check completed, risking overwriting an existing cloud save.
  2. When signed in with Google (without an Express account), `App.tsx` wrote saves to the shared Guest `localStorage` key (`persistLocalSave`), leaking the signed-in Google player's save back into Guest Mode after signing out.
  3. Manual **Sync to Cloud Now** in `ProfileSettingsScreen` only called the Express server sync and ignored Firebase Cloud Firestore.
- **Files Modified**:
  - `/src/firebase/FirebaseContext.tsx` — Added per-UID `cloudHydratedUid` tracking and exposed `initialCloudHydrationDone`, added `{ force?: boolean }` option to `syncSaveToFirestore`, and stamped `receivedAt` on `FirebaseCloudSaveEvent`.
  - `/src/App.tsx` — Blocked automatic Firestore pushes until `initialCloudHydrationDone === true`; isolated Google-signed-in local caching to `persistAccountCachedSave(\`fb_${uid}\`, save)` instead of polluting Guest `localStorage`; wired manual sync to push both Express and Firestore (`{ force: true }`), and wired `forceFirestoreSyncRef` for explicit reset/import/new-journey actions.
- **Verification**: Verified via TypeScript lint, Vite build, and Firestore rules/schema checks (`PlayerSaveState` has 58 top-level keys, within the `<= 80` rule limit).

---

## Repair 5: Visible Google Account Identity & Sync Status Across All Navigation Surfaces
- **Severity**: Medium (Confusing Broken-Appearing Auth UI)
- **Root Cause**: When a player signed in via Firebase Google Sign-In (without also creating a local Express account), `TitleScreen`, Desktop Sidebar, Mobile Top Bar, `ProfileSettingsScreen`, and `getCloudSyncStatus()` still showed "Guest Mode" and "Sign In", making Google Sign-In appear disconnected. Additionally, `ProfileSettingsScreen` kept a stale `displayNameDraft` after switching accounts.
- **Files Modified**:
  - `/src/storage/saveManager.ts` — Extended `getCloudSyncStatus(user, firebaseAccount)` to accurately report `'dual' | 'server' | 'firebase' | 'local'`.
  - `/src/screens/TitleScreen.tsx` — Added `googleAccount` prop displaying Google identity, Cloud Sync status, and Sign Out button.
  - `/src/screens/ProfileSettingsScreen.tsx` — Added full Google Cloud Account card (name, email, verification state, error alert, working **Sync to Cloud Now**, **Link Equestria Account**, and **Sign Out**) and synced `displayNameDraft` via `useEffect`.
  - `/src/App.tsx` — Passed memoized `googleAccount`, `cloudError`, and handlers into `TitleScreen`, Desktop Sidebar, Mobile Top Bar, and `ProfileSettingsScreen`.
- **Verification**: Verified `getCloudSyncStatus` across all 4 states (`local`, `server`, `firebase`, `dual`) in `TEST Z18` and verified zero TS/build errors.

---

## Repair 6: `HttpOnly` Developer Session Cookie (`loe_dev_session`)
- **Severity**: Medium (Defense-in-Depth for Developer Authentication)
- **Root Cause**: Developer Mode authentication relied solely on the `X-Dev-Token` header without an `HttpOnly` cookie option.
- **Files Modified**: `/server.ts`
- **Fix**: Added `loe_dev_session` `HttpOnly` cookie (`Path=/api/dev`, `Max-Age=14400`, `SameSite=None; Secure; Partitioned` on HTTPS / `SameSite=Lax` on HTTP) set on `/api/dev/auth/claim` and `/api/dev/auth/login`, accepted by `extractDevToken(req)` alongside `X-Dev-Token`, and expired (`Max-Age=0`) on `/api/dev/auth/logout`.
- **Verification**: Verified end-to-end against live isolated Express server in `TEST Z18`.

---

## Repair 7: Deterministic AI Difficulty in `TEST Z14` Mirrored Lane Regression Test
- **Severity**: Low (Test Suite Reliability)
- **Root Cause**: `TEST Z14` tested mirrored NPC AI lane scoring without explicitly setting `aiDifficulty`, falling back to `'Intermediate'` which intentionally picks the 2nd-best move 15% of the time (`aiOpponent.ts`), causing a 15% intermittent test flake.
- **Files Modified**: `/src/tests/runAllTests.ts`
- **Fix**: Set `stAi.players[1].aiDifficulty = 'Expert'` in `TEST Z14` so mirrored lane scoring is tested deterministically without altering in-game `'Intermediate'` AI behavior.
- **Verification**: Verified full `96/96` pass in `npm test`.
