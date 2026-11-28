# Known Issues, Limitations & Configuration Notes

1. **Local Equestria Account Email Password Reset (`REQUIRES CONFIGURATION`)**:
   - No SMTP or transactional email provider is configured on the Express server.
   - **Current Behavior**: Signed-in Express account users can change their password securely in **Profile & Settings** (`POST /api/auth/change-password`, which rotates cookies and revokes all other sessions). Google Sign-In users can reset passwords directly through Google Account Recovery. The **Forgot password?** panel in the Sign-In modal honestly discloses both options rather than simulating an email send.
2. **Card Artwork Permanent Cloud Storage (`REQUIRES CONFIGURATION`)**:
   - **42** Built-In Official Kayou scans and all **24** NPC portrait avatars live in `public/assets/` and survive every build automatically.
   - Uploaded **Published Shared Art** is stored in `LOE_DATA_DIR/cms/assets/` (`local_disk_only`) because `FIREBASE_STORAGE_BUCKET` and server-side storage credentials are not yet configured. Until either a persistent volume is mounted at `LOE_DATA_DIR` or Firebase Storage is configured and migrated, always keep an offline copy via **DOWNLOAD COMPLETE CARD LIBRARY BACKUP** in Developer Mode.
3. **Production Server Environment Settings (`REQUIRES CONFIGURATION`)**:
   - `DEV_ADMIN_PASSCODE` is intentionally unset in local development so the first-run developer passcode claim works in dev; set a strong `DEV_ADMIN_PASSCODE` secret before public deployment.
   - `LOE_DATA_DIR` defaults to `.data/` inside the container and must be backed by persistent storage in production.
   - WebSocket multiplayer runs in single-instance memory (`--max-instances=1`, session affinity, `--timeout=3600` required on Cloud Run).
4. **Firebase Console Authorized Domains & Rules Review (`REQUIRES CONFIGURATION`)**:
   - Firebase Auth (Google Sign-In) and Cloud Firestore (`legends-of-equestria-mlp`) are active and verified against `firestore.rules` locally; ensure any custom production domain is added to Firebase Console Authorized Domains and review `firestore.rules` before public release.
5. **Transitive Dependency Advisories (`PARTIALLY VERIFIED`)**:
   - `bun audit` currently reports 4 transitive advisories: 1 high & 1 low in `@grpc/grpc-js@1.9.16` (pulled transitively by `firebase` > `@firebase/firestore`, unused by the browser WebChannel transport or Express server) and 2 moderate in `glob@11.1.0`/`minimatch` (pulled by build/archive tooling). Track for a future `firebase` SDK dependency upgrade.
6. **External Card Source Access (PonyRec vs. Kayou Wiki)**:
   - **PonyRec** (`ponyrec.net`) supports live server-side search via its `robots.txt`-compliant `/cards?q=...` endpoint with SSRF-allowlisted image preview and import.
   - **My Little Pony Kayou Wiki** (`kayoumylittleponycardgame.miraheze.org`) returns HTTP `403` to automated server requests due to Miraheze anti-bot protection; the recovery panel honestly surfaces `bot_protection_403` and provides direct Wiki links plus attributed manual upload.
7. **Niche Compound Card Text Edge Cases**:
   - Core Kayou v1.3.0 timing, setup, Inspo Boost, `<Treat>`, `<Present>`, `{Explore}`, `{Pre-plan}`, interactive decision modals, and continuous triggers are covered and verified; rare compound card clauses with non-standard multi-zone references use deterministic fallback selection and should be checked against official Kayou Q&A rulings when encountered.
