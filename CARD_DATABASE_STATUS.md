# Card Database Status

## Source & Authenticity
- **Catalog File**: `/public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json`
- **Total Indexed Cards**: **1,022** official cards across **7** sets.
- **Data Integrity**: Zero fabricated card names, numbers, rarities, or unofficial effect texts. Every entry reflects the verified catalog export.

## Set Breakdown
| Set Code | Release Name | Subtypes & Focus |
|---|---|---|
| `SD01` | Starter Deck: Friendship Begins | Mane Six starters, Everyday Scenes, core Story Decks |
| `BP01` | Booster Pack 01: Fantasy Wonderland | Character/Event/Item pool & foil parallels |
| `BP02` | Booster Pack 02: Discord | Control Events, Discord mischief & Scene manipulation |
| `BP03` | Booster Pack 03: Nightmare Night | `<Treat>` counters, Princess Luna, Zecora, Nightmare Night |
| `BP04` | Booster Pack 04: Hearth's Warming Eve | `<Present>` tokens, `{Explore}` Scenes, Crystal/Hearth themes |
| `PR` | Promotional Cards | Official promo printings mapped to base printed numbers |
| `TK` | Token Cards | `<Treat>` & named `<Present>` token references |

## Catalog Audit Summary (Kayou Comprehensive Rules v1.3.0)
- **Printed Card Number Integrity**: `0` `printedNumber` collisions across all alt-art (`※`), promo, and foil variants (`BP01-CR01` / `※BP01-CR01`, etc. correctly map to a shared copy cap of 4).
- **Story Decks (`120` cards / `30` Story titles)**: Every Stage I–IV Story set has unique non-empty subtitles verified by `STORY_SUBTITLE_DUPLICATE` validation.
- **Scene Cards (`90` cards)**: Every Scene card includes an explicit `inspireEffect` field (Everyday Scenes grant `+1 Inspiration` until end of Contact, `BP03-ER02` places `<Treat>` on `[Nightmare Night]`, and `BP04-ER03`–`ER06` provide Main Phase `{Explore}`).
- **Item Cards**: `0` multi-item adornment exception cards exist in the current catalog; strict 1-Item-per-Character replacement (`203.0.0`) applies uniformly.

## Card Artwork Handling & Preservation System
- **Unified Central Card Image Registry**: All screens (Card Gallery, Deck Builder, Collection, Pack Opener, Battlefield, and Developer Mode) resolve card imagery through a single authoritative registry hydrated from `GET /api/content/card-library/registry` (with automatic fallback to structured official data placeholders if an image is missing or fails to load, plus runtime load-failure logging).
- **Built-In Official Scans (`42 / 42` Verified on Disk)**: `OFFICIAL_CARD_ARTWORK_MANIFEST` registers **42** authentic Kayou card scans bundled in `public/assets/aistudio/` (Batches #1 + #2). Every file is verified on disk for existence, magic bytes, dimensions, and SHA-256 integrity.
- **Published Shared Art (Server CMS Storage)**: Additional uploaded scans (such as your **889** Published Shared Art library on a populated deployment) are stored in `LOE_DATA_DIR/cms/assets/` and published globally to all players via **IMPORT TO GAME** (`published.json` + `/api/content/assets/:assetId`).
- **Complete Backup, Restore & Storage Migration**: Developer Mode (**Card Database & Importer → Card Library Backup & Storage** and **Config Backups & Restore**) provides live inventory auditing, **VERIFY COMPLETE CARD LIBRARY**, JSON/CSV manifest exports, streaming Single & Multi-Part ZIP backups (`DOWNLOAD COMPLETE CARD LIBRARY BACKUP`), safe ZIP restore with mandatory pre-restore safety backups, card-to-image mapping correction, and a 10-step controlled migration engine to permanent Firebase/Cloud Storage (never deleting original files).
- **Complete Card Artwork Recovery, PC Library Restoration & In-Game Integration**: Developer Mode (**Card Artwork Recovery** and **Card Database & Importer → Complete Artwork Recovery**) combines:
  1. **Full Database Scan (`SCAN ENTIRE CARD DATABASE`)**: Audits all 1,022 cards across all storage layers before marking any card missing, classifying verified, missing, broken, duplicate, unverified, and intentionally unavailable cards by set.
  2. **PC Card Image Library Restore**: Supports multi-folder selection (`webkitdirectory`), multi-file resumable chunked uploads, and ZIP archive uploads preserving folder/set/rarity hints, with magic-byte validation, Zip-Slip protection, manual mapping reassignment, and mandatory pre-import verified safety backups.
  3. **PonyRec & Kayou Wiki External Recovery**: Live robots.txt-compliant **PonyRec** lookup (`/cards?q=...` only, never `/cards/search`) with SSRF-allowlisted preview/import, paired with **My Little Pony Kayou Wiki** MediaWiki API lookup that honestly detects Miraheze HTTP 403 anti-bot challenges and provides direct Wiki card/search links plus attributed manual upload.
  4. **12-Step Verified In-Game Integration & Verification Tool**: Automatically verifies disk/storage writes, SHA-256 checksums, Central Card Image Registry updates, live asset serving, and live `<KayouCardView>` / `<CardThumbnail>` resolution, plus one-click non-destructive broken reference repair and full source-attribution preservation in Backup/Restore ZIPs (`manifests/recovery_attribution_records.json`).
- **Fallback Placeholders**: Cards without published or built-in scans render structured, clearly labelled official data placeholders displaying card number, rarity, Harmony cost/Inspiration, keywords, and rules text.

