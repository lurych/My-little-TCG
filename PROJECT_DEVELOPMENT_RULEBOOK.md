# Legends of Equestria — Permanent Development Rulebook & Preservation Policy

> **AUTHORITATIVE PROJECT POLICY** — Stored permanently in the project repository. Every future developer session and AI-assisted development task **MUST** read and obey this rulebook before modifying any file, asset, or database record.

---

## 1. Golden Rule: Incremental Evolution Only

**NEW PROMPTS MUST EXTEND THE CURRENT PROJECT. THEY MUST NOT RESET, REBUILD, REPLACE, OR REVERT PREVIOUSLY COMPLETED WORK UNLESS EXPLICITLY AUTHORIZED BY THE PROJECT OWNER.**

1. **Never rebuild the game unnecessarily.** Treat Legends of Equestria as an established, continuously developed production codebase.
2. **Never discard existing functionality.** Do not assume a file, route, test, asset, or component is unused simply because it is unfamiliar.
3. **Never replace working systems without authorization.** Reuse and extend existing engines (`gameEngine.ts`, `effectResolver.ts`, `abilityRegistry.ts`, `laneSystem.ts`, `cmsStore.ts`, `accountStore.ts`, `devCentreStore.ts`, `projectPreservationStore.ts`).
4. **Never overwrite existing assets without authorization.** Preserve all 1,022 card records, uploaded card artwork, all playmat backgrounds, cosmetics, portraits, banners, world map artwork, and NPC/quest imagery.
5. **Never reset player data during ordinary development.** Production `.data/accounts.json`, player profiles, collections, decks, unlocked cosmetics, equipped playmats, quest/story progress, daily tasks, and match history are strictly protected.
6. **Never weaken or delete existing regression tests** to make a build appear green.
7. **Always inspect before modifying** — read the target files and trace their dependencies first.
8. **Always checkpoint before modifying** — create a recoverable pre-change checkpoint before starting edits.
9. **Always make targeted changes** — touch only the files genuinely needed for the requested task.
10. **Always run relevant regression tests** (`npm run test:regression`, `npm run lint`, `npm run build`) before marking work complete.
11. **Always verify that changes persist** — record the completed work in the permanent Change Log and create a post-change checkpoint.
12. **Always preserve compatibility with existing features** — if a new prompt conflicts with an existing feature, stop, explain the conflict clearly, and propose a compatible integration rather than silently removing either feature.

---

## 2. Mandatory 8-Stage Safe Development Workflow

Every future development task MUST follow these 8 stages in order:

| Stage | Name | Required Actions |
|---|---|---|
| **STAGE 1** | **INSPECT** | Inspect `docs/PROJECT_INVENTORY.json`, `PROJECT_DEVELOPMENT_RULEBOOK.md`, and all files/systems related to the request. Identify exact dependencies and files that must remain untouched. |
| **STAGE 2** | **CHECKPOINT** | Run `npm run checkpoint -- --kind pre-change --label "<task summary>"` (or create a Pre-Change Checkpoint in Developer Mode → Project Preservation). Records current Git commit + verified SHA-256 file snapshot archive before any edits begin. |
| **STAGE 3** | **PLAN** | List exact files to create/modify, affected systems, potential conflicts with completed work, and whether any reversible database migration is required. |
| **STAGE 4** | **IMPLEMENT** | Make surgical, targeted edits. Keep unrelated systems untouched. Do not regenerate entire files or screens when localized edits suffice. |
| **STAGE 5** | **VALIDATE** | Verify compilation (`npm run build`), static types (`npm run lint`), and new feature tests. |
| **STAGE 6** | **REGRESSION TEST** | Run the full regression suite (`npm run test:regression`) covering accounts, cards, artwork sync, playmats, lanes, abilities, multiplayer, quests, world map, CMS publishing, and preservation itself. Never mark a task complete if essential tests fail. |
| **STAGE 7** | **SAVE VERSION** | Create a verified Post-Change Checkpoint (`npm run checkpoint -- --kind post-change --label "<task summary>"`), update `docs/PROJECT_INVENTORY.json` (`npm run inventory:refresh`), and record the structured Change Log entry. |
| **STAGE 8** | **REPORT** | Report what changed, what existing systems were preserved, exact test results, active checkpoint version ID, and any outstanding issues. |

---

## 3. Separation of Development vs. Published Live Game

Legends of Equestria enforces strict boundaries between:

1. **Development Source Code** (`src/`, `server.ts`, `public/`, `docs/`, `scripts/`, root config) — versioned via **Git commits/tags + SHA-256 verified gzipped source snapshots** (`LOE_DATA_DIR/preservation/checkpoints/`).
2. **Unpublished CMS Drafts** (`LOE_DATA_DIR/cms/draft.json`) — staged edits visible only in Developer Mode preview until explicitly validated and published via **IMPORT TO GAME**.
3. **Published Shared Live Content** (`LOE_DATA_DIR/cms/published.json`, `LOE_DATA_DIR/cms/assets/`, `LOE_DATA_DIR/cms/versions/`) — served globally to all players across devices without requiring app reinstallation.
4. **Production Player Data** (`LOE_DATA_DIR/accounts.json`, `LOE_DATA_DIR/playtest-reports.json`) — backed up **separately** from source-code checkpoints (`LOE_DATA_DIR/preservation/data-backups/`).
5. **Automated Test Data** — tests MUST run against isolated temporary directories (`mkdtempSync` + custom `LOE_DATA_DIR`) and MUST NEVER mutate live player accounts or production `.data/` files.

---

## 4. Database, Save Schema & Asset Protection Rules

- **Current Save Schema**: Version `5` (`src/storage/saveManager.ts`, `validateAndMigrateSave`).
- **Before any schema or storage migration**:
  1. Create a verified **Separate Data & Asset Backup** (`accounts_and_saves` or `full_data_and_assets`).
  2. Record the current schema version and write an additive, backward-compatible migration preserving all existing player accounts, decks, collections, cosmetics, equipped playmats, quests, daily tasks, and stats.
  3. Test migration forward compatibility and verify rollback via the pre-migration data backup.
- **Asset Integrity**:
  - Restoring a source-code checkpoint **NEVER** overwrites or deletes `LOE_DATA_DIR/accounts.json`, `LOE_DATA_DIR/cms/assets/`, `LOE_DATA_DIR/cms/published.json`, or `.env*`.
  - When replacing an uploaded CMS image, previous versions remain preserved in `LOE_DATA_DIR/cms/versions/` so published versions can be rolled back independently.

---

## 5. Handling Failed, Interrupted, or Uncertain Development Tasks

If a session encounters a build error, test timeout/hang, failed migration, interrupted generation, incomplete file write, or unexpected reload:

1. **STOP** making unrelated changes on top of an uncertain working tree.
2. Run `npm run checkpoint:status` (or open Developer Mode → **Project Preservation**) to identify the **last known good checkpoint** and inspect the diff against the current working tree (`compareCheckpoints(lastGoodId, 'WORKING_TREE')`).
3. Verify checkpoint SHA-256 integrity (`npm run checkpoint:verify`).
4. Identify which files were completely and validly updated vs. partially written.
5. Preserve all recoverable valid work (create a `manual` safety checkpoint before reverting anything).
6. Restore or repair only the broken files/systems, then re-run `npm run lint`, `npm run build`, and `npm run test:regression` before continuing.
7. Never assume a task persisted simply because a previous chat turn stated it finished — verify directly against disk, Git log, and the checkpoint index.

---

## 6. Quick Reference Commands

```bash
# Inspect current version, Git status, working tree drift & protected data counts
npm run checkpoint:status

# Create a pre-change checkpoint before starting any edit
npm run checkpoint -- --kind pre-change --label "Before feature X" --systems "Card Engine,UI"

# Refresh machine-readable project inventory
npm run inventory:refresh

# Run the complete permanent regression suite
npm run test:regression

# Verify integrity of all saved checkpoints
npm run checkpoint:verify

# Create a post-change checkpoint after all tests pass
npm run checkpoint -- --kind post-change --label "Completed feature X" --systems "Card Engine,UI"
```
