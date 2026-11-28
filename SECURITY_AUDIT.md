# Security Audit Report — Legends of Equestria

This report summarizes the full-stack security audit covering authentication, session cookies, CSRF/CSWSH protection, Firestore security rules, API error handling, upload/archive validation, SSRF protection, and third-party dependencies.

## 1. Security Posture Summary

| Security Domain | Status | Details |
|---|---|---|
| **Password Storage & Verification** | `VERIFIED` | Express accounts hash passwords using `crypto.scryptSync` with 16-byte random salts and constant-time `crypto.timingSafeEqual`. Session tokens are stored as SHA-256 hashes on disk. |
| **Password Change & Session Rotation** | `REPAIRED` | Added `POST /api/auth/change-password` verifying the current password, rotating the active `loe_session` cookie, and revoking **all** other active HTTP & WebSocket sessions for that account. |
| **Session Cookies & Client Storage** | `REPAIRED` | Player sessions use `HttpOnly` `loe_session` cookies (`SameSite=None; Secure; Partitioned` over HTTPS) with bearer tokens kept strictly in memory (zero `localStorage` tokens). Developer sessions now also set an `HttpOnly` `loe_dev_session` cookie scoped to `Path=/api/dev`. |
| **CSRF & Cross-Site WebSocket Protection** | `VERIFIED` | All mutating `/api/*` requests reject cross-site `Origin` headers (`403`) and require same-origin `Origin` or `X-Requested-With: XMLHttpRequest` for cookie auth. `/ws/multiplayer` rejects cross-site browser upgrades with `403`. |
| **API Error Handling & Stack Trace Hygiene** | `REPAIRED` | Previously, malformed JSON on `/api/*` returned Express's default HTML `400` page leaking `SyntaxError` and `/app/applet/node_modules/...` paths. Added a 4-argument JSON error middleware returning clean JSON (`400` / `413` / `500`) with zero stack/path disclosure. |
| **Route Authorization & Developer Isolation** | `VERIFIED` | Audited all `/api/dev/*` routes: `0` unguarded admin endpoints. Unauthenticated calls to `/api/account/save`, `/api/auth/change-password`, and `/api/dev/*` return `401`. |
| **Cloud Firestore Security Rules** | `VERIFIED` | `firestore.rules` enforces strict owner/admin isolation, public-vs-private email separation (`/private/account`), immutable `role`/`uid`/`createdAt`, save payload schema & key-count limits (`<= 80`), and default deny. Passed `npx eslint firestore.rules` (`0` errors) and `firestore.rules.test.ts` (all 12 invariant checks). |
| **Multi-Account Local Cache Isolation** | `REPAIRED` | Google-authenticated sessions now cache saves under isolated `fb_${uid}` keys instead of writing into the shared Guest `localStorage` key, preventing cross-account save leakage on sign-out. |
| **DOM / Code Injection Sinks** | `VERIFIED` | Static scan confirmed `0` instances of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or shell command injection across `server.ts` and `src/`. |
| **File Upload, ZIP Restore & SSRF Defenses** | `VERIFIED` | Image uploads validate magic bytes (PNG/JPEG/WebP/GIF only; blocks SVG/HTML) and 5 MB caps. ZIP restore blocks raw Zip-Slip traversal (`../`). External card image proxy enforces strict host allowlist + `robots.txt` compliance. |
| **Rate Limiting** | `VERIFIED` | Per-IP rate limiters protect `/api/auth/login`, `/api/auth/register`, `/api/auth/change-password`, `/api/multiplayer/room/:code`, `/api/chat/*`, and `/api/playtest/report`. |
| **Third-Party Dependency Audit** | `PARTIALLY VERIFIED` | `bun audit` reports 4 transitive advisories (1 high & 1 low in `@grpc/grpc-js@1.9.16` via `firebase` > `@firebase/firestore`, 2 moderate in `glob`/`minimatch` via build/archive tooling). No direct vulnerable calls in app routes. |

---

## 2. Live Proof-of-Concept Verification Results

Verified against both an isolated production-mode Express server (`TEST Z18`) and the live server on port `3000`:

1. **Malformed JSON Information Leak Fix**
   - Request: `POST /api/auth/login` with body `{bad json` and `Content-Type: application/json`.
   - Before repair: Returned HTTP `400` HTML containing `SyntaxError` and `/app/applet/node_modules/body-parser/...` stack trace.
   - After repair: Returns HTTP `400` `application/json` -> `{"error":"Malformed JSON request body."}` with zero HTML, stack traces, or filesystem paths.

2. **Unauthorized Access Blocking**
   - `PUT /api/account/save` without session -> HTTP `401` JSON `{"error":"Not signed in."}`.
   - `POST /api/auth/change-password` without session -> HTTP `401` JSON `{"error":"Not signed in."}`.
   - `GET /api/dev/cms/state` without developer auth -> HTTP `401` JSON `{"error":"Developer authorization required..."}`.

3. **Cross-Site CSRF Protection**
   - `POST /api/auth/login` with `Origin: https://evil.example` -> HTTP `403` JSON `{"error":"Cross-site request blocked."}`.
   - Cross-site WebSocket upgrade to `/ws/multiplayer` with `Origin: https://evil-attacker.example` -> HTTP `403` (verified in `TEST Z5`).

4. **Password Change & Multi-Session Revocation**
   - Registered an account with two active session cookies (`sessionA` and `sessionB`).
   - Calling `POST /api/auth/change-password` on `sessionA` rotated `loe_session` to a new token, revoked `sessionB` (`GET /api/auth/me` returned `authenticated: false`), rejected the old password on login, and authenticated cleanly with the rotated cookie and new password.

5. **Developer `HttpOnly` Session Cookie**
   - `POST /api/dev/auth/claim` issued `Set-Cookie: loe_dev_session=...; Path=/api/dev; HttpOnly; ...`.
   - `GET /api/dev/auth/status` authenticated using only that cookie (without `X-Dev-Token`).
   - `POST /api/dev/auth/logout` expired the cookie (`Max-Age=0`) and revoked the server-side session immediately.

---

## 3. Transitive Dependency Advisories (`bun audit`)

| Package | Severity | Path | Risk Assessment |
|---|---|---|---|
| `@grpc/grpc-js` (`1.9.16`) | High & Low | `firebase` -> `@firebase/firestore` -> `@grpc/grpc-js` | Used only by Node gRPC transport inside the Firestore SDK; the browser client uses Firestore WebChannel/HTTP transport (`src/firebase/FirebaseContext.tsx`), and the Express server does not invoke Firestore gRPC. Track for next `firebase` SDK upgrade. |
| `glob` (`11.1.0`) / `minimatch` | Moderate (2) | Build / ESLint / `archiver` tooling | Not exposed to untrusted user glob expressions at runtime. |

---

## 4. Pre-Production Security Checklist

- [ ] **Set `DEV_ADMIN_PASSCODE`** in production hosting environment secrets (12+ chars) so the first-run developer claim flow is permanently locked.
- [ ] **Review & Verify `firestore.rules`** in the Firebase Console for project `legends-of-equestria-mlp` before public launch.
- [ ] **Verify Reverse Proxy Headers** (`X-Forwarded-Proto: https`, `X-Forwarded-Host`) so `Secure; SameSite=None; Partitioned` cookies and same-origin checks operate correctly behind HTTPS load balancers.
- [ ] **Mount Persistent Storage (`LOE_DATA_DIR`)** with restricted filesystem permissions so account hashes and backups are retained safely across container restarts.
- [ ] **Upgrade `firebase` SDK** in a scheduled maintenance pass to clear transitive `@grpc/grpc-js` advisories once compatible.
