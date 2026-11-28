# Legends of Equestria — Complete Card Effect Engine Audit (Kayou MLP TCG Comprehensive Rules v1.3.0)

## Scope
This document records the Stage 1 complete audit of all **1,022 cards** in `/public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json` and the gameplay engine across `src/engine/gameEngine.ts`, `src/engine/effectResolver.ts`, `src/engine/cardEffectCatalog.ts`, `src/engine/cardSandboxTester.ts`, `src/engine/aiOpponent.ts`, and `server.ts`.

All card records in `public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json` remain strictly read-only.

---

## 1. Kayou MLP TCG v1.3.0 Rules Compliance Checklist
| Rule Area | Official v1.3.0 Behavior | Current Status |
|---|---|---|
| Deck Construction | 1 Main Character, 50 Main Deck (Character/Event/Item, max 4 copies per `printedNumber`), 15 Scene Deck (Everyday exempt from 4-copy cap), 4 Story Deck (Stages I–IV same `mainTitle`, unique subtitles) | Compliant (`gameEngine.ts`) |
| Match Prep & Opening Turns | 7-step setup, sequential Mulligan (`bottomOrder`), Turn 1 starting 1 face-down Starting Scene + 1 Turn-1 Scene & skips Draw/Contact, Turn 2 skips Contact | Compliant (`gameEngine.ts`, `server.ts`) |
| Turn Structure | Start (Untap Scenes/Characters, Upkeep triggers including Present Rival-first order) -> Draw -> Add 1 face-up Scene (or recycle Retirement) -> Main -> Contact (skipped Turns 1–2) -> End (Expire until-end-of-turn, hand limit 10 without triggering discard-by-effect, pass turn) | Compliant (`gameEngine.ts`) |
| Scene Costs & Harmony | Pay Harmony Cost by tapping Scenes in Scene Area; `{Explore}` taps Ready Scene; `{Inspo Boost}` adds +1 Inspo until End of Contact (`Priority` active -> defending; restricted on Everyday / once-per-Contact on some Scenes) | Compliant (`gameEngine.ts`) |
| Item Adornment Rule | Maximum 1 Item per Character; attaching new Item moves previous adorned Item to Retirement Area (`ON_ITEM_RETIRED` fires cleanly) | Compliant (`effectResolver.ts`) |
| Card Effect Mechanics | Declarative structured Ability IR with trigger registry, loop guard, continuous aura evaluation, Contact & Effect replacement hooks, and atomic multi-step resolution | Upgraded in Stages 2–4 |

---

## 2. Card Type & Mechanic Inventory (All 1,022 Cards)
- **Main Characters (`60`)**: Starter deck identity cards; no in-play activated/triggered abilities.
- **Tokens (`10` total, `7` unique rule texts)**:
  - `TK01` (Treat Token reference)
  - `TK02`–`TK07` (Mane Six Presents: Twilight Sparkle's, Fluttershy's, Pinkie Pie's, Applejack's, Rainbow Dash's, Rarity's Present) + blank/promo tokens `TK08`–`TK10`.
- **Scenes (`90` total, `14` unique rule texts)**: Everyday Scenes (`Inspo Boost` restrictions), Adventure-area buffs (`Rarity`, `Applejack`, `Twilight Sparkle`, `Nightmare Night`, `Pet`, `Earth Pony`, `Unicorn`, `Pegasus`), and `{Explore}` Scenes (including `BP04-ER06` requiring an Ally with a Present).
- **Stories (`120` total, `72` unique texts)**: Stages I–IV triggered on Story Promotion (`Story`, `{Deliver Present}`, `{Unwrap Present}`, `{Treat for you!}`), including conditional `"if ..."` Stories, Retirement recovery (single/dual/mill+add), Scene flip/untap/tap, Deck top reveal/mill, Plan peek/remove, and global Inspiration buffs/debuffs.
- **Events (`140` total, `106` unique texts)**: Preconditions (`Only use when...`, `If...`), modal choices (`Choose 1`), multi-target selection, cost reduction, movement/switching, Scene manipulation, Present/Treat placement & unwrapping, Pre-plan interception, Contact protection, Baking Lesson (`BP02-SPR10`), Somnambula guessing game (`BP04-SPR13`), and immediate-win conditions (`BP03-SPR07`, `BP04-SPR07`).
- **Items (`50` total, `41` unique texts)**: Restriction (`Only adorn [X]`), passive scaling buffs (`Party Cannon`, `Party Cart`, `Super Spicy Sauce`, `Seeds of Truth`), granted `{Adventure}` / `{Farewell}` abilities (`Fire Ruby`, `Daring Do's Adventure`, `Recorder`, `Smartypants`), `Pre-plan` Item adorn (`BP02-SPR27 Intelligence Toys`), and replacement-on-retire (`BP01-SPR23 Soda`, `BP03-SPR24 Pinkie's Tent`, `BP04-SPR28 Rarity's Tent`, `SD01-SPR07`).
- **Characters (`552` total, `307` unique texts)**: Vanilla stat lines + `[APPEAR]`, `[FAREWELL]`, `[ACTIVATED]` (with `Tap`, `Discard`, `<Treat>` removal, Cost reduction), `[PREPLAN]` (on Story activation AND field-listener `[PREPLAN]` triggers like `BP03-GR08`), `[PASSIVE]` (static buffs, cost modifiers, zone triggers, Contact/Event replacement shields like `BP04-GR12 Mage Meadowbrook`, `BP03-GR11`, `BP03-GR12`).

---

## 3. Concrete Bugs & Discrepancies Found in Stage 1 Audit
1. **False Static Coverage Claims (`cardEffectCatalog.ts`)**: `analyzeCardEffectCoverage()` previously stamped `1,021 / 1,022` cards `IMPLEMENTED_VERIFIED` based solely on coarse verb regex checks without checking conditions, secondary clauses, or passing behavioral tests.
2. **Inline `if ...` Preconditions Ignored on Story Cards (`effectResolver.ts`)**: Story effects starting with `"When promoted to this stage, if there is any [Pet]..."` (`BP01-C31`, `BP02-C34`, `BP02-C35`, `BP02-C38`, `BP03-C38`, `BP03-C46`, `BP04-C26`) bypassed `checkConditionText` because `enqueueTextInstructions` only checked if the full string began with `if ` or `only use when `.
3. **`BP01-C46 Suited For Success` Missing Comma**: Printed text `"When promoted to this stage, choose 1 [Rarity] in Your Retirement Area add it to hand."` omitted the comma after `Retirement Area`, causing the regex to skip `RETIREMENT_PICK`.
4. **Dual / Multi-Filter Retirement Picks (`BP03-C27`, `BP03-CR12`, `SD01F-SR01`)**:
   - `BP03-C27`: `"choose 1 Event and 1 [Nightmare Night] in your Retirement Area, add them to Hand."`
   - `BP03-CR12`: `"Choose 1 Event and 1 Item in your Retirement Area, add them to Hand."`
   - `SD01F-SR01`: `"Choose 1 Event or Item in your Retirement Area, add it to Hand."`
   Single-pick regexes previously dropped the second filter or failed to combine `Event or Item`.
5. **Mill-Then-Recover Sequence (`BP04-C46`, `BP04-CR06`, `BP04-SR12`, `BP04-U14`, `BP03-SPR13`)**: Deck mill MUST resolve strictly before scanning the Retirement Area for eligible targets.
6. **Both-Side `<Treat>` Placement (`BP03-C34`, `BP03-GR03`)**: `"put 1 <Treat> on each [Nightmare Night] in your and your Rival's Adventure Areas"` previously updated only the active player's slots and skipped the Rival's `[Nightmare Night]` Characters.
7. **`BP02-C30` & `BP02-C42` Movement Bugs**:
   - `BP02-C30 Hurricane Fluttershy` hardcoded `[Spitfire]` instead of `[Pegasus]`.
   - `BP02-C42 May the Best Pet Win!` excluded movement-tailed lines from interactive targeting, silently auto-picking instead of prompting the player.
8. **`BP03-SPR24 Pinkie's Tent` Replacement Scope**: Replacement previously triggered only in Contact retirement (`reason === 'contact'`) and missed Effect retirement (`reason === 'effect'`), despite printed text `"When Adorned Character Retires, move this Item to Retirement Area and choose 1 Character in Rival's Adventure Area, it gets -2 Inspiration until the end of turn instead."`
9. **`BP02-SPR24 Party Cannon` & `BP02-SPR25 Party Cart` & `BP02-SPR27 Intelligence Toys`**: Need declarative passive scaling (`your + rival characters`, `[Party Cart]` count in Retirement) and `Intelligence Toys` Pre-plan adorning.
10. **`BP04-SPR17 Upside Down` & `BP04-SPR21`**: Multi-target Event preconditions must fail closed unless `>= 2` eligible Targets exist (e.g., 2 Rival Characters to Switch Positions; 2 Ally Characters sharing equal Inspiration).
11. **`BP04-C39 Applejack and the Very Fancy Feast`**: Must specifically target a **face-down tapped Scene** in your Scene Area, turn it face-up, AND untap it.
12. **`SD01F-SPR01` / `SD01A-SPR03` Single-Target Contact Protection**: Must never fall back to protecting the entire board if `targetSlot` is omitted.
13. **`CharacterInstance.grantedActivatedAbilities` Omission**: Special summon paths (`PREPLAN_SUMMON_TO_ADVENTURE`, `CHOOSE_RETIREMENT_CARD`) omitted initializing `grantedActivatedAbilities: []`.
14. **Genuine Ambiguous Card Catalog Texts (`AMBIGUOUS_TEXT`)**:
    - `BP01::BP01-SR06` (`Rarity`): `[PASSIVE] If there is any [Opal] in your Adventure Area, draw 1 card.` — Trigger timing / per-turn cap is omitted in printed text; must NOT draw infinitely on every passive check. Flagged `AMBIGUOUS_TEXT` for developer/designer review.
    - `BP01::BP01-CR10` (`Applejack` base edition): `[PASSIVE] Choose 2 Scenes in your Scene Area, untap them.` (while alt-arts `※BP01-CR10` and `※BP01-CR10P` print `[APPEAR] Choose 2 Scenes in your Scene Area, untap them.`). Flagged `AMBIGUOUS_TEXT` on the base catalog record while preserving alt-art `[APPEAR]` behavior without inventing text on the base record.
