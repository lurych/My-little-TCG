# Legends of Equestria — Complete Card Library Backup Guide

This guide explains how to safely back up, verify, and download the complete **Legends of Equestria** card image library so that every **Published Shared Art** image (such as your 889 published scans) and every **Built-In Official Scan** (all 42 bundled scans in `public/assets/aistudio/`) is permanently preserved offline and across deployments.

---

## Why Immediate Offline Backups Matter

- **Built-In Official Scans (42 files)** live inside `public/assets/aistudio/` and are bundled in the repository and build output.
- **Published Shared Art** (for example, `889/889` published scans) lives in `LOE_DATA_DIR/cms/assets/` (defaulting to `.data/cms/assets/`) alongside `assets-index.json`, `published.json`, and `draft.json`.
- If `LOE_DATA_DIR` is on an ephemeral container filesystem (the default `.data/` when no persistent Cloud Run volume or Firebase Storage bucket is attached), a container rebuild or redeploy can wipe `.data/`.
- **Always download a verified ZIP backup to your own computer** after large artwork imports and before any deployment, container rebuild, or migration.

---

## Step-by-Step: Creating & Downloading a Complete Card Library Backup

1. Open **Developer Mode** and authenticate with your developer session.
2. Navigate to either:
   - **Card Database & Importer → Card Library Backup & Storage**, or
   - **Config Backups & Restore** (the Card Library Preservation panel sits prominently at the top).
3. Review the live counts banner:
   - **Published Shared Art**: live count on storage (`Verified / Registered`)
   - **Built-In Official Scans**: `42 / 42` verified on disk
   - **Unpublished Shared Drafts**: any drafts not yet published via **IMPORT TO GAME**
   - **Unregistered / Unmapped Disk Files**: flagged safely without auto-deleting anything
4. *(Recommended)* Click **VERIFY COMPLETE CARD LIBRARY** first to confirm every published image and all 42 built-in scans pass disk existence, magic-byte image validation, and SHA-256 checksum checks.
5. Choose your packaging mode:
   - **Single Complete ZIP** *(default)*: packages the entire library into one streaming ZIP archive.
   - **Multi-Part Split ZIP**: splits large libraries into fixed-size ZIP parts (configurable max part size, e.g., `80 MB` per part) if you prefer smaller downloads or have a slow connection.
6. Click **DOWNLOAD COMPLETE CARD LIBRARY BACKUP**.
7. Watch the live progress bar:
   - **Discovering** → **Streaming ZIP Packaging** (shows packaged file count, bytes, and current filename) → **Post-Generation ZIP Verification** (re-opens every generated ZIP part with `AdmZip` and verifies every required manifest, checksum file, and packaged image byte size before completing).
   - You can click **Cancel** safely at any time during generation; temporary `.tmp` files are cleaned up automatically without touching any live card artwork.
8. Once verified, the browser automatically downloads the `.zip` archive (or provides per-part download buttons for Multi-Part ZIPs). You can also re-download any backup from **Backup History** as long as it remains on server disk.

---

## Archive Folder Structure

Every generated ZIP uses a predictable, self-contained directory layout:

```text
Legends_of_Equestria_Card_Library_Backup/
├── Published_Shared_Art/
│   └── <cardId>__<originalFileName>
├── Built_In_Official_Scans/
│   └── <cardId>__<originalFileName>
├── manifests/
│   ├── complete_manifest.json          # Full unified manifest across all 1,022 cards
│   ├── complete_manifest.csv           # Spreadsheet-friendly CSV export
│   ├── card_to_image_mappings.json     # Exact cardId <-> assetId <-> archive path mappings
│   ├── card_metadata_export.json       # Official card metadata (cardId, number, set, rarity, subtype)
│   └── image_inventory.json            # Detailed inventory snapshot with dimensions & formats
├── import_history/
│   └── artwork_import_history.json     # Developer artwork batch import history records
├── verification/
│   ├── sha256_checksums.json           # Per-image SHA-256 & exact byte sizes inside the ZIP
│   └── verification_report.json        # Full pre-backup verification report
└── backup_info/
    └── backup_info.json                # Backup ID, timestamp, format version, app version, part info
```

---

## Exporting Standalone Manifests (JSON / CSV)

From the same panel, you can also click **Export Manifest JSON** or **Export Manifest CSV** to download an immediate snapshot of every card's mapping status, SHA-256 checksum, file format, dimensions, and storage location without generating a full binary ZIP.

---

## Recommended Offline Preservation Routine

1. Store downloaded ZIP archives in at least **two independent locations** (e.g., local hard drive + external drive or personal cloud storage such as Google Drive / Dropbox / iCloud).
2. Keep the SHA-256 digest shown in **Backup History** alongside the file if archiving long-term.
3. For server-side durability across rebuilds, configure either:
   - **Persistent Mounted Volume** at `LOE_DATA_DIR`, and/or
   - **Firebase Storage / Cloud Storage** using the server-side environment variables documented in `.env.example` (`LOE_STORAGE_PROVIDER=firebase_storage`, `FIREBASE_STORAGE_BUCKET`, and server-side credentials), then run the **10-Step Safe Storage Migration** from the **Permanent Storage & Migration** tab.
