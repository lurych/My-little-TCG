# Legends of Equestria — Kayou MLP TCG Implementation Status

## 1. Official Opening-Hand Mulligan (`MULLIGAN` Phase)
- **Verified Kayou Rules Implemented**:
  1. Normal game setup shuffles each player's 50-card Main Deck, 15-card Scene Deck, and orders their 4-stage Story Deck (`I → II → III → IV`).
  2. Each player sets aside **4 face-down Plans** from the top of the Main Deck and draws **5 opening cards** (`phase: 'MULLIGAN'`).
  3. Players inspect all 5 opening cards in hand and choose **Keep Hand** or **Mulligan (Max 1 per match)**.
  4. Choosing Mulligan places **all 5 opening cards on the bottom of the Main Deck** and draws **5 replacement cards**, preserving strict 50-card conservation (`hand + mainDeck + plans + retirement = 50`), then prompts **Confirm Final Hand**.
  5. Second mulligans are disallowed in both `getLegalActions` and `applyAction`.
  6. The first Turn (`START → MAIN`) does not begin until **both** seats finalize their hands (`mulliganState[0].completed && mulliganState[1].completed`).
- **Support**: Works across Scripted Tutorial, Casual/Campaign/Tournament AI matches (via `shouldAIMulligan`), and Online PvP (`server.ts` & `redactStateForPlayer`).

---

## 2. Guided 8-Lesson Scripted Tutorial (`src/engine/tutorialScript.ts`)
- Built directly on the real `gameEngine` rules engine (`mode: 'tutorial'`) with predetermined opening hands, controlled deck draws, and a scripted Spike opponent (`chooseScriptedTutorialOpponentAction`).
- **Lessons**:
  1. **Lesson 1 — Understanding the Battlefield**: Playmat zones, Main Character, Plans, Scenes, Decks, Retirement, Adventure Lanes.
  2. **Lesson 2 — Card Types & Opening Mulligan**: Card anatomy, Harmony costs, Inspiration power, and interactive Mulligan decision.
  3. **Lesson 3 — Playing Cards & Harmony Resources**: Cost legality, illegal over-cost explanations, Turn 1 face-down Scene.
  4. **Lesson 4 — Friends & Battlefield Interactions**: `[APPEAR]` synergy (`Owlowiscious` checking `[Twilight Sparkle]` on board).
  5. **Lesson 5 — Event Cards**: Condition validation, interactive targeting, effect resolution, post-resolution Retirement.
  6. **Lesson 6 — Item Cards**: `"Only adorn [...]"` trait restrictions (`Today's Homework`), adornment UI, and granted `ACTIVATE_ITEM` abilities.
  7. **Lesson 7 — Turn Progression & Contact Combat**: Left-to-right Lane Contact, Inspo Boost vs Pass, combat ties & retirements.
  8. **Lesson 8 — Winning the Match**: Unopposed `INTERVENE` vs `PROMOTE` Story Stage IV victory, with post-tutorial option to launch unrestricted duels.
- **Replay & Progress**: Individual lessons `1–8` can be jumped to or restarted at any time via `BattleTutorialCoach`, with `tutorialLessonsCompleted` and `tutorialCompleted` saved per profile.

---

## 3. Event Card Resolution & Multi-Step `PendingDecision` System
- Interactive `PendingEffectStep[]` queue + `PendingDecision` pipeline in `src/engine/effectResolver.ts` + `src/components/PendingDecisionModal.tsx`:
  - **Direct Target Events** (`getEventTargetSpec` + `slotMatchesTargetClause`) filter valid lanes by faction/trait, cost caps, Inspiration thresholds, `<treat>`, `Present`, and Item state.
  - **Modal Branch Events** (`Choose 1:` e.g. `BP04-SPR03`, `BP04-SPR05`): suspend cleanly into `CHOOSE_MODAL_OPTION` decisions and only retire the Event via `FINISH_EVENT_TO_RETIREMENT` after choice resolution.
  - **Reveal Top-N Events** (`REVEAL_TOP_PICK`, e.g. `SD01-SPR04`, `BP03-SPR20`, `BP03-SPR21`): display revealed cards for selective hand addition and return remainder to Retirement / Top / Bottom as printed.
  - **Opponent-Choice Events** (`BP04-SPR09` Baking Lesson) and **Non-Character Targets** (`CHOOSE_ITEM_TARGET`, `CHOOSE_RETIREMENT_CARD`, `CHOOSE_SCENE`, `CHOOSE_HAND_CARD`, `SOMNAMBULA_GUESS`) resolve step-by-step across `MAIN`, `CONTACT`, and `END` phases.
  - **PvP Safe**: `redactStateForPlayer` masks secret `revealedCards` / options from non-deciding seats.

---

## 4. Item Card Placement, Activation & Replacement Effects
- **`"Only adorn [...]"` enforcement** via `itemCanAdornCharacter`, `getLegalActions`, `applyAction`, and playmat slot highlighting.
- **Activated Granted Abilities** (`ACTIVATE_ITEM`, e.g. `SD01-SPR08 Today's Homework`, `BP02-SPR26 Fire Ruby`): surfaced directly per adorned Character lane with `Use Item` UI controls and AI scoring.
- **Contact Retirement Replacement** (`retireCharacterAtSlot`, e.g. `SD01-SPR07 Funny Glasses`): prevents Contact retirement and sacrifices the adorning Item into Retirement Area instead.

---

## 5. Card-to-Card Trigger Engine (`emitGameEvent`)
- Centralized loop-safe event bus with `firedIds` deduplication handling:
  - `ON_APPEAR`, `ON_CONTACT_WIN`, `ON_RIVAL_RETIRED`, `ON_ALLIED_RETIRED`, `ON_ITEM_ADORNED`, `ON_ITEM_RETIRED`, `ON_SCENE_REVEALED`, `ON_STORY_PROMOTE`, `ON_END_OF_TURN`, plus `<treat>` / `<present>` unwrap triggers.

---

## 6. Automated Test Coverage (`src/tests/runAllTests.ts`)
- **23/23 passing** via `npx tsx src/tests/runAllTests.ts`, covering:
  - 1,022-card database & all 7 sets
  - 70-card deck validation & PonyRec multi-format import/export
  - Official Opening-Hand Mulligan (5 cards + 4 plans, bottom-of-deck 5 redraw, max 1 mulligan, double confirmation gate, 50-card conservation)
  - Modal, Reveal Top-N, Rival Decision, and Targeted Event resolution & Retirement timing
  - Item adornment restrictions, `ACTIVATE_ITEM`, and Contact replacement Items
  - Scripted Tutorial Lessons 1–8 checkpoints, illegal-action guidance, and AI/Online PvP sync
