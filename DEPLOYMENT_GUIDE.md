# Deployment Guide — Legends of Equestria

## 1. Standard Web + Multiplayer Server Deployment
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the Vite + PWA production bundle:
   ```bash
   npm run build
   ```
3. Verify automated tests and Firestore rules before deploying:
   ```bash
   npm test
   npx tsx firestore.rules.test.ts
   npx eslint firestore.rules
   ```
4. Start the production Express + WebSocket server on port `3000` (or `PORT` env var):
   ```bash
   NODE_ENV=production npm run start
   ```
   On Node.js `v22.23+`, `node server.ts` runs directly without an extra build step for `server.ts`.

---

## 2. Production Environment & Hosting Requirements
Before opening the server to public players, configure these settings in your hosting platform (e.g., Google Cloud Run):

1. **Lock Developer Mode (`DEV_ADMIN_PASSCODE`)**:
   - Set `DEV_ADMIN_PASSCODE` as a server secret (minimum 12+ characters).
   - This immediately disables the first-run developer claim route (`/api/dev/auth/claim`) so no public visitor can claim developer access.
2. **Mount Persistent Data Storage (`LOE_DATA_DIR`)**:
   - Point `LOE_DATA_DIR` to a persistent disk or mounted Cloud Storage volume (defaults to `.data/` inside the container).
   - Required so Express player accounts (`accounts.json`), friendships, chat history, competitive ELO/seasons, tournaments, published CMS card artwork, and developer backups survive deployments and container restarts.
3. **WebSocket Multiplayer Scaling**:
   - Deploy with `--max-instances=1`, enable session affinity, and set request timeout to `--timeout=3600` so real-time WebSocket match rooms, matchmaking queues, and spectator streams stay synchronized on one authoritative server instance.
4. **HTTPS & Reverse Proxy Headers**:
   - Ensure your load balancer or reverse proxy forwards `X-Forwarded-Proto: https` and `X-Forwarded-Host` so `HttpOnly; Secure; SameSite=None; Partitioned` cookies (`loe_session`, `loe_dev_session`) and same-origin CSRF/CSWSH checks work across desktop, mobile, and embedded previews.

---

## 3. Firebase Authentication & Cloud Firestore Configuration
Firebase Authentication (Google Sign-In) and Cloud Firestore save sync are already wired via `firebase-applet-config.json` and `src/firebase/FirebaseContext.tsx`:
- **Firebase Project**: `legends-of-equestria-mlp`
- **Firestore Database ID**: `ai-studio-legendsofequestr-2df9c420-60fc-4c05-bdbc-daac7eae461a`
- **Before Production Launch**:
  1. Add your production custom domain(s) to **Firebase Console -> Authentication -> Settings -> Authorized domains** so Google Sign-In popups/redirects succeed on the live URL.
  2. Review and verify `firestore.rules` in the Firebase Console before opening to public traffic.
  3. Keep `firebase-applet-config.json` synced with the deployed project; client config keys are public identifiers protected by Firestore Security Rules and Authorized Domains.

---

## 4. Optional External Services (Not Currently Configured)
- **Permanent Cloud Card Artwork Storage**: To migrate uploaded CMS card artwork off local disk (`local_disk_only`), set `FIREBASE_STORAGE_BUCKET` and server-side service account credentials in your server environment, then run the 10-step Safe Storage Migration inside Developer Mode.
- **Email Password Reset (Express Local Accounts)**: Local Equestria accounts currently support authenticated password changes in **Profile & Settings** (`POST /api/auth/change-password`), while Google accounts recover passwords via Google Account Recovery. To add self-service email reset links for local accounts, integrate a transactional email provider (SMTP / Resend / SendGrid) and signed expiring reset tokens on the server.

---

## 5. Installing as a Mobile PWA
- **Android (Chrome / Edge)**: Tap the in-app **Install App** button or browser menu -> *Install app*.
- **iPhone / iPad (Safari)**: Tap **Install on iOS** -> *Share* -> *Add to Home Screen*.
