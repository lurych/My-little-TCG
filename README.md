# Legends of Equestria — My Little Pony Kayou TCG RPG

**Legends of Equestria** is a mobile-first, PWA-installable browser Collectible Card Game RPG built around the official **My Little Pony Kayou Trading Card Game** ruleset and card database.

## Key Features
- **Complete Official Kayou Card Catalog (1,022 Cards)**: Indexed directly from the verified JSON release (`SD01`, `BP01`, `BP02`, `BP03`, `BP04`, `PR`, `TK`), preserving official card numbers, rarities, keywords, Story Stages I–IV, and game text.
- **Official Card Artwork Library**: Displays clearly labelled artwork placeholders by default (never fabricating fake official card art), with single-card and bulk auto-matching user scan uploads stored locally.
- **Verified Kayou TCG Rules Engine**: Full 70-card deck rules (1 Main Character + 50 Main + 15 Scene + 4 Story), Turn 1 first-player adjustments, Force of Harmony Scene tapping, 3-lane Contact & ties, Inspo Boost, Intervene Plan & Pre-plan triggers, Story Promotion to Stage IV victory, BP03 `<Treat>` tokens, and BP04 `<Present>` & `{Explore}` mechanics.
- **Pony Character Creator & RPG World**: Customizable Pony avatar across 11 Equestria locations, 12 NPCs with Friendship Levels 1–10 and Companion perks, 5 Campaign Chapters, Main/Side/Character/Daily quests, and Achievements.
- **Deck Builder, Analyzer & Booster Packs**: Multi-zone deck editor, legality validator, curve/consistency analyzer, deck comparison, text/JSON import & export, and gameplay-only Harmony Bits pack opening with transparent odds.
- **AI Opponents, Simulator & Authoritative WebSocket PvP**: 4 AI difficulty tiers, 5 AI personalities, live headless match simulation, 3-round local Harmony Cup, and Express + WebSocket (`/ws/multiplayer`) online rooms, shareable `?room=CODE` links, and ranked matchmaking.
- **Social Multiplayer — Friends, Live Presence & Match Chat**: Player search, public Pony profiles, persistent friend requests & block lists, real-time online/in-lobby/in-match presence, direct friend duel invitations, and collapsible Lobby & In-Match Chat with Pony avatars, unread badges, mute, and private reporting.
- **Cinematic Kayou Tabletop & Holographic Cards**: Physical playmat lighting with subtle ambient stardust, collectible beveled card frames with character/elemental crests, interactive pointer-tracked & mobile-ambient rainbow foil (`CR`, `GR`, `SPR`, `RR`, `PR`, `SR`), smooth deck-to-hand & slot-to-retirement flight arcs, Contact clash lunges with elemental impact bursts, Story Promotion fanfares, Victory celebrations, and optional Web Audio battle cues (all honoring Reduced Motion settings).
- **Offline-First & PWA Installable**: Works offline with versioned `localStorage` persistence, JSON save backup/restore, and service worker caching.

## Quick Commands
- `npm run dev` — Starts Express + Vite dev server + WebSocket multiplayer on port `3000`
- `npm test` — Runs the automated rules, database, deck, progression, and multiplayer test suite
- `npm run lint` — Runs strict TypeScript typechecking (`tsc --noEmit`)
- `npm run build` — Builds production Vite bundle (`dist/`)
- `npm run start` — Runs production Express + WebSocket server serving `dist/`
