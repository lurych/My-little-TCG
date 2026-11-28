# Official Kayou My Little Pony TCG Rules Reference (Comprehensive Rules v1.3.0)

Implemented in `src/engine/deckValidation.ts`, `src/engine/gameEngine.ts`, and `src/engine/effectResolver.ts`.
Authoritative Reference: **KAYOU My Little Pony Card Game Comprehensive Rules v1.3.0** (`MLP_TCG_Comprehensive_Regulation_v1.3.0.pdf`).

## 1. Deck Construction Rules (Rule 102)
- **Main Character**: Exactly `1` card (`main-character`).
- **Main Deck**: Exactly `50` cards (`character`, `event`, `item`).
- **Scene Deck**: Exactly `15` cards (`scene`).
- **Story Deck**: Exactly `4` cards (`story`) sharing one exact `mainTitle` across **Stage I, Stage II, Stage III, and Stage IV**, each with a **unique non-empty `subtitle`** (`102.1.3`).
- **Copy Limit**: Maximum `4` copies per normalized `printedNumber` across foil, parallel, and promo variants (`※` prefix stripped), **except** Everyday Scenes (`isEveryday: true`) which are exempt from the 4-copy cap (`102.1.2`).

## 2. Official 7-Step Match Setup & Opening Flow (Rule 103)
1. **Determine First Player (`103.1.0`)**: Cryptographic RNG dice roll-off (ties reroll cleanly); higher roller becomes First Player (`startingPlayer`).
2. **Present Main Character & Reveal Story Deck Stage I (`103.2.0`)**: Both Main Characters anchor the battlefield and Story Decks are ordered I → II → III → IV.
3. **Shuffle Main Deck & Scene Deck (`103.3.0`)**: Cryptographic Fisher-Yates shuffle.
4. **Draw Opening Hand (`103.4.0`)**: Both players draw **5 cards** (`mainDeck.length === 45`).
5. **Sequential Opening Mulligan (`103.4.1a–c`)**:
   - **First Player decides first**, then **Second Player decides**.
   - At most **1 Mulligan** per player: return opening cards to the **bottom of Main Deck in chosen order (`bottomOrder`)**, then draw **5 replacement cards**, then confirm final opening hand.
6. **Place 4 Plans (`103.4.2`)**: **After both players complete Mulligan**, place the top **4 Main Deck cards** face-down on Story Stages I–IV (`mainDeck.length === 41`).
7. **Setup Starting Scenes (`103.4.3`)**: **After both players complete Mulligan**:
   - **First Player** puts the top card of their Scene Deck into their Scene Area **face-down**.
   - **Second Player** puts the top card of their Scene Deck into their Scene Area **face-up**.

## 3. Turn Structure (Rules 401–405)
Global `turnNumber` increments by `1` at every turn transition (`1` = First Player's opening turn, `2` = Second Player's opening turn, `3` = First Player's second turn, etc.).

1. **Start Phase (`402.1.0–402.4.3`)**:
   - **Step 1 — Untap (`402.1.0`)**: Untap all Characters and Scenes controlled by the Active Player.
   - **Step 2 — Draw (`402.2.0`)**: Active Player draws 1 card from Main Deck (**skipped only on Global Turn 1** for First Player). Attempting to draw from an empty Main Deck loses immediately (`104.2.0, 502.1.1c`).
   - **Step 3 — Add Scene (`402.3.0`)**: Put the top card of Scene Deck into Scene Area **face-up** (skipped if Scene Deck is empty).
     - Resulting opening Scenes: Turn 1 First Player controls `[face-down (Setup), face-up (Turn 1)]` (2 Ready Scenes); Turn 2 Second Player controls `[face-up (Setup), face-up (Turn 2)]` (2 Ready Scenes, 6 cards in hand).
   - **Step 4 — Upkeep (`402.4.0`)**: Trigger Start-of-Turn / `<Present>` unwraps. Active Player chooses first, Rival chooses second; **Rival's Upkeep effects resolve first, then Active Player's**.
2. **Main Phase (`403`)**:
   - Tap Scenes (`faceUp` or `faceDown`) to pay **Force of Harmony** costs.
   - Play **Characters** into any empty Adventure Slot (`1–3`), cast **Events**, or adorn **Items** (`max 1 Item per Character` per `203.0.0`; adorning a new Item moves the existing Item to Retirement and emits `ON_ITEM_RETIRED` per `503.2.2`).
   - Activate Character/Item abilities or BP04 `{Explore}` Scenes (`faceUp` → `faceDown`).
   - **Turns 1 & 2 Contact Restriction (`404.1.0`)**: Global Turns **1 and 2 skip Contact Phase entirely** and transition directly to End Phase.
3. **Contact Phase (`404`, Global Turn 3+, Columns 1 → 2 → 3 left-to-right)**:
   - **Contested Column (`404.3.1–404.3.5a`)**:
     - Active Player gets Inspo Boost priority first and may flip multiple legal face-up Scenes face-down sequentially until passing (`PASS_INSPO_BOOST`), then Rival acts until passing (`204.5.2`: tapped face-up Scenes can still Inspo Boost unless `{Explore}` or blocked by keyword/`<Treat>` rules).
     - Compare effective Inspiration: higher wins and retires opponent's Character; **on a tie, both Characters retire**.
     - `"until the end of Contact"` (`END_OF_CONTACT`) modifiers clear when that column finishes.
   - **Unopposed Column**: Active Player chooses **Intervene Rival's Plan** (removes lowest-stage Plan; triggers `{Pre-plan}` if present and moves to Retirement, else returns to Rival's hand) or **Promote Story Stage** (requires no Rival Plan on that Stage; advances Stage I→IV and triggers Story Effect; **Stage IV wins immediately**).
4. **End Phase (`405.1.0–405.3.0`)**:
   - **Step 1**: Emit `ON_END_OF_TURN` triggers.
   - **Step 2 (Erase Step)**: Expire `END_OF_TURN` modifiers and temporary turn flags.
   - **Step 3 (Hand-Size Limit)**: If Active Player holds `> 10` cards, prompt interactive `DISCARD_CHOICE` down to `10` cards; per Rule `602.3.0`, End Phase hand-limit discards do **not** trigger `ON_CARD_DISCARDED` abilities.

---

## 4. Seven-Part v1.3.0 Rules Audit Report Summary
1. **Verified Compliant Core**: Deck construction (`50/15/4/1` + Everyday exemption + `printedNumber` cap), tie double-retire, Story Stage IV instant win, `{Pre-plan}`, `{Explore}`, `<Treat>`, and hidden-state server redaction.
2. **Resolved Timing & Setup Discrepancies**: Replaced simultaneous out-of-order setup with true 7-step setup (4 Plans after Mulligan, Step 7 Scenes separate from Turn 1/2 Start Phase Scenes), sequential First→Second Mulligan with custom `bottomOrder`, Global Turn `turnNumber <= 2` Contact skip, Upkeep Step `<Present>` Rival-then-Active resolution, multi-boost Active→Rival priority loop, `END_OF_CONTACT` cleanup, 1-Item replacement, End Phase 10-card hand-limit discard without discard triggers, and empty Main Deck immediate loss.
3. **Match Preparation & Opening Turns**: Enforced First Player 5 cards + 2 Scenes (`[false, true]`) + skip Draw/Contact; Second Player 5→6 cards + 2 face-up Scenes (`[true, true]`) + skip Contact; Turn 3 normal Draw + 3rd Scene + Contact unlocked.
4. **Catalog Verification**: Audited all `1,022` cards (`SD01`, `BP01`–`BP04`, `PR`, `TK`); `0` `printedNumber` collisions, `120/120` Story cards verified with unique non-empty subtitles, `90/90` Scene cards verified with explicit `inspireEffect` rules, `0` multi-item exception cards.
5. **Multiplayer Synchronization**: Authoritative WebSocket server rejects out-of-order Mulligans, validates 5-element `bottomOrder` permutations, enforces Turn 1–2 Contact skip, and preserves exact turn/phase state on reconnect.
6. **UI & Tutorial Synchronization**: Updated `MulliganModal`, `BattleArenaScreen`, `tutorialScript.ts`, and `BattleTutorialGuide` copy to reflect sequential Mulligan, bottom-of-deck ordering, Upkeep Present prompts, and Turns 1–2 no-Contact indicators.
7. **Automated Verification**: Added explicit `TEST A`–`TEST H` suite + WebSocket E2E; `46/46` tests passing.

