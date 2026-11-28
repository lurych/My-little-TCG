import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Eye,
  Flag,
  GraduationCap,
  HelpCircle,
  History,
  Link2,
  Music,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Undo2,
  User,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import {
  MlpPlaymatSurface,
  PlaymatPhaseChevronTrack,
  PlaymatSlotFiligree,
} from '../components/PlaymatBackdropArt';
import {
  getNpcPlaymatId,
  preloadPlaymatArtwork,
  resolveEffectivePlaymatId,
} from '../data/cosmetics/playmatCatalog';
import { soundEngine } from '../audio/soundEngine';
import type { AuthUser } from '../auth/authClient';
import {
  DeckZoneSummaryModal,
  FlyingCardAnimation,
  FlyingCardOverlay,
  RetirementPileModal,
} from '../components/BattleTabletopModals';
import {
  ArenaAmbientMotes,
  BattleVfxEvent,
  BattleVfxLayer,
  VictoryCelebrationOverlay,
} from '../components/BattleVfxLayer';
import { CardThumbnail } from '../components/CardThumbnail';
import { ChatToggleButton, MultiplayerChatBox } from '../components/MultiplayerChatBox';
import { NpcPortrait } from '../components/NpcPortrait';
import { getNpcById } from '../data/characters/npcs';
import {
  getContactSlotForPlayer,
  getLaneDisplayOrderForPerspective,
  getLaneLabel,
  getLaneMeta,
  getOpponentLaneDisplayOrder,
  getOpposingLaneIndex,
  isMirroredNpcBattle,
} from '../engine/laneSystem';
import {
  BattleTutorialCoach,
  RulesQuickReferenceModal,
  TutorialCompletionModal,
} from '../components/BattleTutorialGuide';
import { DiceRollIntroModal } from '../components/DiceRollIntroModal';
import { CardClashAnim, KayouCardView } from '../components/KayouCardView';
import { MulliganModal } from '../components/MulliganModal';
import { isBoardTargetingDecision, PendingDecisionModal } from '../components/PendingDecisionModal';
import {
  CardBackMini,
  LaneClashBadge,
  MainCharacterMatSlot,
  MainDeckPileSlot,
  RetirementPileSlot,
  SceneDeckPileSlot,
  SceneMatRow,
  StoryPlansMatZone,
} from '../components/PlaymatZones';
import { cardDB } from '../data/cards/cardDatabase';
import { getCosmeticSpec, getSkinSpec } from '../data/cosmetics/cosmeticCatalog';
import { getNpcSleeveId } from '../data/cosmetics/sleeveCatalog';
import { EQUESTRIA_LOCATIONS } from '../data/locations/equestriaLocations';
import { getCardElementalTheme } from '../game/cardTheme';
import { chooseAIAction } from '../engine/aiOpponent';
import {
  getCardPlayabilityReason,
  getCharacterAbilityStatus,
  getEffectiveHarmonyCost,
  getEffectiveInspiration,
} from '../engine/effectResolver';
import { applyAction, getLegalActions } from '../engine/gameEngine';
import {
  analyzePlayerTutorialDeck,
  buildDynamicTutorialSteps,
  chooseScriptedTutorialOpponentAction,
  computeTutorialLessonFromState,
  createTutorialMatchAtLesson,
  explainTutorialIllegalAttempt,
  getTutorialContextualGuidance,
  TUTORIAL_LESSONS,
  TUTORIAL_TOUR_ZONES,
  TutorialTourZoneId,
  validateTutorialGuidedAction,
} from '../engine/tutorialScript';
import type { MatchRewardsSummary, PostBattleRedirectSuggestion } from '../game/progressionManager';
import { CardImageOverride, KayouCard } from '../types/card';
import type { BlockedChatUser, ChatMessage } from '../types/chat';
import { ACHIEVEMENTS } from '../data/campaign/storyCampaign';
import { GameAction, GameState, MatchResult } from '../types/game';
import type { MatchResultSummaryPayload, RematchOfferPayload } from '../types/multiplayerHub';
import { PlayerSaveState } from '../types/rpg';
import type { MultiplayerStatus } from '../multiplayer/wsClient';
import { stabilityMonitor } from '../utils/stabilityMonitor';

interface BattleArenaScreenProps {
  save: PlayerSaveState;
  initialState: GameState;
  mySeatIndex: 0 | 1;
  isOnlinePvp: boolean;
  roomCode?: string | null;
  currentUser?: AuthUser | null;
  matchChatMessages?: ChatMessage[];
  blockedChatUsers?: BlockedChatUser[];
  matchChatOpen?: boolean;
  matchChatUnreadCount?: number;
  chatError?: string | null;
  opponentConnected?: boolean;
  chatConnected?: boolean;
  onToggleMatchChat?: () => void;
  onCloseMatchChat?: () => void;
  onSendMatchChat?: (text: string) => Promise<boolean>;
  onBlockChatUser?: (userId: string, displayName: string) => Promise<void>;
  onUnblockChatUser?: (userId: string) => Promise<void>;
  onReportChatMessage?: (msg: ChatMessage, reason: string) => Promise<boolean>;
  onOpenAuth?: (mode: 'login' | 'register') => void;
  onClearChatError?: () => void;
  onViewProfile?: (userId: string) => void;
  opponentNpcId?: string;
  challengeDifficulty?: PlayerSaveState['campaignDifficulty'];
  customImages: Record<string, CardImageOverride>;
  matchRewards?: MatchRewardsSummary | null;
  onSendOnlineAction?: (action: GameAction) => void;
  onInspectCard: (card: KayouCard) => void;
  onMatchFinished: (result: MatchResult, npcId?: string, notifications?: string[]) => void;
  onTutorialLessonCompleted?: (lessonNumber: number) => void;
  onStartNormalDuelAfterTutorial?: () => void;
  onToggleMusic?: () => void;
  onReportConnectionIssue?: () => void;
  mpStatus?: MultiplayerStatus;
  mpDetail?: string;
  onRetryConnection?: () => void;
  // Spectator mode, disconnect grace & post-match multiplayer hub features
  isSpectator?: boolean;
  spectatorCount?: number;
  allowSpectators?: boolean;
  onOpenShareWatchLink?: () => void;
  opponentReconnectDeadlineAt?: number | null;
  matchResultSummary?: MatchResultSummaryPayload | null;
  rematchOffer?: RematchOfferPayload | null;
  opponentUserId?: string;
  onRequestRematch?: () => void;
  onRespondRematch?: (action: 'accept' | 'decline') => void;
  onViewOpponentProfile?: (userId: string) => void;
  onViewMatchHistory?: () => void;
  onLeaveSpectate?: () => void;
  postBattleSuggestion?: PostBattleRedirectSuggestion | null;
  onExecutePostBattleRedirect?: (suggestion: PostBattleRedirectSuggestion) => void;
  onExitArena: () => void;
}

const STAGE_LABELS = ['0', 'I', 'II', 'III', 'IV'];

const BattleArenaScreenInner: React.FC<BattleArenaScreenProps> = ({
  save,
  initialState,
  mySeatIndex,
  isOnlinePvp,
  roomCode = null,
  currentUser = null,
  matchChatMessages = [],
  blockedChatUsers = [],
  matchChatOpen = false,
  matchChatUnreadCount = 0,
  chatError = null,
  opponentConnected = true,
  chatConnected = true,
  onToggleMatchChat,
  onCloseMatchChat,
  onSendMatchChat,
  onBlockChatUser,
  onUnblockChatUser,
  onReportChatMessage,
  onOpenAuth,
  onClearChatError,
  onViewProfile,
  opponentNpcId,
  challengeDifficulty,
  customImages,
  matchRewards,
  onSendOnlineAction,
  onInspectCard,
  onMatchFinished,
  onTutorialLessonCompleted,
  onStartNormalDuelAfterTutorial,
  onToggleMusic,
  onReportConnectionIssue,
  mpStatus,
  mpDetail,
  onRetryConnection,
  isSpectator = false,
  spectatorCount = 0,
  allowSpectators = false,
  onOpenShareWatchLink,
  opponentReconnectDeadlineAt = null,
  matchResultSummary = null,
  rematchOffer = null,
  opponentUserId,
  onRequestRematch,
  onRespondRematch,
  onViewOpponentProfile,
  onViewMatchHistory,
  onLeaveSpectate,
  postBattleSuggestion = null,
  onExecutePostBattleRedirect,
  onExitArena,
}) => {
  const isTutorialMatch = initialState.mode === 'tutorial';
  const activePlayerDeck = useMemo(
    () => save.decks.find((d) => d.id === save.activeDeckId) ?? save.decks[0],
    [save.decks, save.activeDeckId]
  );
  const tutorialDeckProfile = useMemo(
    () => (isTutorialMatch && activePlayerDeck ? analyzePlayerTutorialDeck(activePlayerDeck) : null),
    [isTutorialMatch, activePlayerDeck]
  );
  const dynamicTutorialLessons = useMemo(
    () => (tutorialDeckProfile ? buildDynamicTutorialSteps(tutorialDeckProfile) : TUTORIAL_LESSONS),
    [tutorialDeckProfile]
  );
  const [gameState, setGameState] = useState<GameState>(initialState);
  const [diceDismissed, setDiceDismissed] = useState<boolean>(
    () => !initialState.diceRoll || initialState.actionCount > 0 || initialState.mode === 'tutorial'
  );
  const [selectedHandIdx, setSelectedHandIdx] = useState<number | null>(null);
  const [draggedHandIdx, setDraggedHandIdx] = useState<number | null>(null);
  const [hoverDropTarget, setHoverDropTarget] = useState<string | number | null>(null);
  const [undoStack, setUndoStack] = useState<Array<{ state: GameState; label: string }>>([]);
  const [showLog, setShowLog] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reportedResult, setReportedResult] = useState(false);
  const [showTutorialCoach, setShowTutorialCoach] = useState<boolean>(isTutorialMatch);
  const [userAckLesson1, setUserAckLesson1] = useState<boolean>(false);
  const [manualLessonOverride, setManualLessonOverride] = useState<number | null>(null);
  const [touredZones, setTouredZones] = useState<TutorialTourZoneId[]>([]);
  const [lastTouredZoneId, setLastTouredZoneId] = useState<TutorialTourZoneId | null>(null);
  const [inspectedOpeningCard, setInspectedOpeningCard] = useState<boolean>(false);
  const [showTutorialHint, setShowTutorialHint] = useState<boolean>(false);
  const [illegalNotice, setIllegalNotice] = useState<string | null>(null);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [retirementModalOwner, setRetirementModalOwner] = useState<'me' | 'opp' | null>(null);
  const [deckZoneInfoModal, setDeckZoneInfoModal] = useState<{ owner: 'me' | 'opp'; zone: 'main' | 'scene' } | null>(null);
  const [flyingAnimations, setFlyingAnimations] = useState<FlyingCardAnimation[]>([]);
  const [vfxEvents, setVfxEvents] = useState<BattleVfxEvent[]>([]);
  const [slotClashAnims, setSlotClashAnims] = useState<Record<string, CardClashAnim>>({});
  const [storyPulseOwner, setStoryPulseOwner] = useState<'me' | 'opp' | null>(null);
  const [justDrawnIndices, setJustDrawnIndices] = useState<Set<number>>(new Set());
  const [flashedSlots, setFlashedSlots] = useState<Set<string>>(new Set());
  const [turnBanner, setTurnBanner] = useState<{ id: number; title: string; subtitle: string; isMine: boolean } | null>(null);
  const [reconnectSecondsLeft, setReconnectSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!opponentReconnectDeadlineAt || opponentConnected) {
      setReconnectSecondsLeft(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((opponentReconnectDeadlineAt - Date.now()) / 1000));
      setReconnectSecondsLeft(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [opponentReconnectDeadlineAt, opponentConnected]);

  const myDeckElRef = useRef<HTMLButtonElement | null>(null);
  const oppDeckElRef = useRef<HTMLButtonElement | null>(null);
  const myRetirementElRef = useRef<HTMLButtonElement | null>(null);
  const oppRetirementElRef = useRef<HTMLButtonElement | null>(null);
  const myHandTrayElRef = useRef<HTMLDivElement | null>(null);
  const oppHandFanElRef = useRef<HTMLDivElement | null>(null);
  const centerArenaElRef = useRef<HTMLElement | null>(null);
  const mySlotElRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const oppSlotElRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const myStoryZoneElRef = useRef<HTMLDivElement | null>(null);
  const oppStoryZoneElRef = useRef<HTMLDivElement | null>(null);
  const mySceneRowElRef = useRef<HTMLDivElement | null>(null);
  const oppSceneRowElRef = useRef<HTMLDivElement | null>(null);

  const prevSlotUidsRef = useRef<Set<string>>(new Set());
  const prevAnimStateRef = useRef<GameState | null>(null);
  const currentSlotUids = useMemo(() => {
    const s = new Set<string>();
    gameState.players.forEach((p) =>
      p.adventureSlots.forEach((c) => {
        if (c) s.add(c.uid);
      })
    );
    return s;
  }, [gameState]);

  const newlyEnteredUids = useMemo(() => {
    const fresh = new Set<string>();
    currentSlotUids.forEach((uid) => {
      if (!prevSlotUidsRef.current.has(uid)) fresh.add(uid);
    });
    return fresh;
  }, [currentSlotUids]);

  useEffect(() => {
    prevSlotUidsRef.current = currentSlotUids;
  }, [currentSlotUids]);

  useEffect(() => {
    if (isOnlinePvp) {
      setGameState(initialState);
    }
  }, [initialState, isOnlinePvp]);

  // Keep stability monitor aware of active match & card effect decision context for diagnostics
  useEffect(() => {
    const activeEffectLabel = gameState.pendingDecision
      ? `${gameState.pendingDecision.sourceCardName ?? gameState.pendingDecision.prompt} (${gameState.pendingDecision.kind})`
      : `${gameState.phase} · Turn ${gameState.turnNumber}`;
    stabilityMonitor.setContext({
      inMatch: gameState.phase !== 'GAME_OVER',
      roomCode: isOnlinePvp ? roomCode : null,
      activeEffect: activeEffectLabel,
    });
    return () => {
      stabilityMonitor.setContext({
        inMatch: false,
        activeEffect: null,
      });
    };
  }, [gameState.phase, gameState.turnNumber, gameState.pendingDecision, isOnlinePvp, roomCode]);

  const oppSeatIndex: 0 | 1 = mySeatIndex === 0 ? 1 : 0;
  const me = gameState.players[mySeatIndex];
  const opp = gameState.players[oppSeatIndex];
  const opponentNpc = opponentNpcId ? getNpcById(opponentNpcId) : undefined;
  const mySleeveId = me.sleeveId ?? save.activeSleeveId;
  const oppSleeveId = opp.sleeveId ?? getNpcSleeveId(opponentNpcId);
  const myPlaymatId = resolveEffectivePlaymatId(me.playmatId ?? save.activePlaymatId, save);
  const oppPlaymatId = resolveEffectivePlaymatId(opp.playmatId ?? getNpcPlaymatId(opponentNpcId));

  // Preload & cache only the 2 active playmats needed for this match
  useEffect(() => {
    void preloadPlaymatArtwork(myPlaymatId);
    void preloadPlaymatArtwork(oppPlaymatId);
  }, [myPlaymatId, oppPlaymatId]);

  const myMcCard = cardDB.getCardById(me.mainCharacterId);
  const oppMcCard = cardDB.getCardById(opp.mainCharacterId);

  // Track real GameState transitions to play non-blocking card draw, play, attach, retire & turn animations
  useEffect(() => {
    const prev = prevAnimStateRef.current;
    prevAnimStateRef.current = gameState;
    if (!prev || prev.matchId !== gameState.matchId) return;

    const prevMe = prev.players[mySeatIndex];
    const prevOpp = prev.players[oppSeatIndex];
    const reduced = save.settings.reducedMotion;
    const spawned: FlyingCardAnimation[] = [];
    const spawnedVfx: BattleVfxEvent[] = [];
    const nextClashAnims: Record<string, CardClashAnim> = {};
    let nextStoryPulse: 'me' | 'opp' | null = null;
    const timeouts: number[] = [];

    const toBox = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    };

    const boxCenter = (box: { left: number; top: number; width: number; height: number }) => ({
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    });

    const centerFallback = toBox(centerArenaElRef.current) ?? {
      left: typeof window !== 'undefined' ? window.innerWidth * 0.45 : 300,
      top: typeof window !== 'undefined' ? window.innerHeight * 0.4 : 260,
      width: 90,
      height: 120,
    };

    // 1. Player Card Draw animation (Deck -> Hand)
    if (me.hand.length > prevMe.hand.length && me.mainDeck.length < prevMe.mainDeck.length && gameState.phase !== 'MULLIGAN') {
      soundEngine.playCardDraw();
      const addedCount = me.hand.length - prevMe.hand.length;
      const freshIndices = new Set<number>();
      for (let i = prevMe.hand.length; i < me.hand.length; i++) {
        freshIndices.add(i);
      }
      setJustDrawnIndices(freshIndices);
      timeouts.push(window.setTimeout(() => setJustDrawnIndices(new Set()), 480));
      const deckBox = toBox(myDeckElRef.current);
      const handBox = toBox(myHandTrayElRef.current);
      if (!reduced && deckBox && handBox) {
        const destLeft = Math.max(handBox.left + 12, handBox.left + handBox.width - 135);
        for (let i = 0; i < Math.min(3, addedCount); i++) {
          const cid = me.hand[prevMe.hand.length + i];
          spawned.push({
            id: `draw-me-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'draw',
            cardId: cid,
            from: deckBox,
            to: { left: destLeft - i * 18, top: handBox.top + 8, width: 100, height: 140 },
          });
        }
      }
    }

    // 2. Rival Card Draw animation (Deck -> Rival Hand Fan, hidden sleeve only!)
    if (opp.hand.length > prevOpp.hand.length && opp.mainDeck.length < prevOpp.mainDeck.length && gameState.phase !== 'MULLIGAN') {
      const deckBox = toBox(oppDeckElRef.current);
      const fanBox = toBox(oppHandFanElRef.current) ?? centerFallback;
      if (!reduced && deckBox) {
        spawned.push({
          id: `draw-opp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'opp_draw',
          sleeveId: oppSleeveId,
          from: deckBox,
          to: fanBox,
        });
      }
    }

    // 3. Summoned Character animations, slot summon burst, retire trajectories & newly adorned Item flash
    const flashSet = new Set<string>();
    const myHandBox = toBox(myHandTrayElRef.current) ?? centerFallback;
    const oppHandBox = toBox(oppHandFanElRef.current) ?? centerFallback;
    const curMyUids = new Set(me.adventureSlots.map((c) => c?.uid).filter(Boolean));
    const curOppUids = new Set(opp.adventureSlots.map((c) => c?.uid).filter(Boolean));
    const prevMyUids = new Set(prevMe.adventureSlots.map((c) => c?.uid).filter(Boolean));
    const prevOppUids = new Set(prevOpp.adventureSlots.map((c) => c?.uid).filter(Boolean));

    ([0, 1, 2] as const).forEach((col) => {
      const curMy = me.adventureSlots[col];
      const prevMyAtSlot = prevMe.adventureSlots[col];
      const curMyBox = toBox(mySlotElRefs.current[col]);
      if (curMy && !prevMyUids.has(curMy.uid) && curMyBox) {
        if (!reduced) {
          spawned.push({
            id: `play-me-${curMy.uid}`,
            kind: 'play',
            cardId: curMy.cardId,
            from: myHandBox,
            to: curMyBox,
          });
        }
        const cObj = cardDB.getCardById(curMy.cardId);
        const pt = boxCenter(curMyBox);
        spawnedVfx.push({
          id: `vfx-summon-me-${curMy.uid}`,
          kind: 'summon_land',
          x: pt.x,
          y: pt.y,
          theme: getCardElementalTheme(cObj).id,
        });
      }
      if (curMy && prevMyAtSlot && curMy.adornedItems.length > prevMyAtSlot.adornedItems.length) {
        flashSet.add(`me-${col}`);
        soundEngine.playEffectResolve();
        if (curMyBox) {
          const lastItem = curMy.adornedItems[curMy.adornedItems.length - 1];
          const itemCard = cardDB.getCardById(lastItem.cardId);
          if (!reduced) {
            spawned.push({
              id: `attach-me-${lastItem.uid}`,
              kind: 'attach',
              cardId: lastItem.cardId,
              from: myHandBox,
              to: curMyBox,
            });
          }
          const pt = boxCenter(curMyBox);
          spawnedVfx.push({
            id: `vfx-attach-me-${lastItem.uid}`,
            kind: 'ability_pulse',
            x: pt.x,
            y: pt.y,
            theme: getCardElementalTheme(itemCard).id,
          });
        }
      }
      // Track retired player character directly from its vacated slot
      if (prevMyAtSlot && !curMyUids.has(prevMyAtSlot.uid) && curMyBox) {
        const retBox = toBox(myRetirementElRef.current);
        if (!reduced && retBox) {
          spawned.push({
            id: `ret-slot-me-${prevMyAtSlot.uid}`,
            kind: 'retire',
            cardId: prevMyAtSlot.cardId,
            from: curMyBox,
            to: retBox,
          });
        }
        const pt = boxCenter(curMyBox);
        spawnedVfx.push({
          id: `vfx-ret-me-${prevMyAtSlot.uid}`,
          kind: 'retire_dissolve',
          x: pt.x,
          y: pt.y,
          theme: getCardElementalTheme(cardDB.getCardById(prevMyAtSlot.cardId)).id,
        });
        soundEngine.playCardRetire();
      }

      const curOpp = opp.adventureSlots[col];
      const prevOppAtSlot = prevOpp.adventureSlots[col];
      const curOppBox = toBox(oppSlotElRefs.current[col]);
      if (curOpp && !prevOppUids.has(curOpp.uid) && curOppBox) {
        if (!reduced) {
          spawned.push({
            id: `play-opp-${curOpp.uid}`,
            kind: 'play',
            cardId: curOpp.cardId,
            from: oppHandBox,
            to: curOppBox,
          });
        }
        const cObj = cardDB.getCardById(curOpp.cardId);
        const pt = boxCenter(curOppBox);
        spawnedVfx.push({
          id: `vfx-summon-opp-${curOpp.uid}`,
          kind: 'summon_land',
          x: pt.x,
          y: pt.y,
          theme: getCardElementalTheme(cObj).id,
        });
      }
      if (curOpp && prevOppAtSlot && curOpp.adornedItems.length > prevOppAtSlot.adornedItems.length) {
        flashSet.add(`opp-${col}`);
        if (curOppBox) {
          const lastItem = curOpp.adornedItems[curOpp.adornedItems.length - 1];
          const pt = boxCenter(curOppBox);
          spawnedVfx.push({
            id: `vfx-attach-opp-${lastItem.uid}`,
            kind: 'ability_pulse',
            x: pt.x,
            y: pt.y,
            theme: getCardElementalTheme(cardDB.getCardById(lastItem.cardId)).id,
          });
        }
      }
      // Track retired rival character directly from its vacated slot
      if (prevOppAtSlot && !curOppUids.has(prevOppAtSlot.uid) && curOppBox) {
        const retBox = toBox(oppRetirementElRef.current);
        if (!reduced && retBox) {
          spawned.push({
            id: `ret-slot-opp-${prevOppAtSlot.uid}`,
            kind: 'retire',
            cardId: prevOppAtSlot.cardId,
            from: curOppBox,
            to: retBox,
          });
        }
        const pt = boxCenter(curOppBox);
        spawnedVfx.push({
          id: `vfx-ret-opp-${prevOppAtSlot.uid}`,
          kind: 'retire_dissolve',
          x: pt.x,
          y: pt.y,
          theme: getCardElementalTheme(cardDB.getCardById(prevOppAtSlot.cardId)).id,
        });
        soundEngine.playCardRetire();
      }
    });

    // 4. Fallback Retirement pile entry for Events / Discards not originating from a field slot
    if (!reduced && me.retirementArea.length > prevMe.retirementArea.length && spawned.every((s) => !s.id.startsWith('ret-slot-me'))) {
      const retBox = toBox(myRetirementElRef.current);
      if (retBox) {
        const cid = me.retirementArea[me.retirementArea.length - 1];
        const cardObj = cardDB.getCardById(cid);
        const isEvt = cardObj?.subtype === 'event';
        spawned.push({
          id: `ret-me-${Date.now()}-${me.retirementArea.length}`,
          kind: isEvt ? 'event' : 'retire',
          cardId: cid,
          from: isEvt ? myHandBox : centerFallback,
          to: retBox,
        });
        if (isEvt) {
          const cpt = boxCenter(retBox);
          spawnedVfx.push({
            id: `vfx-event-me-${Date.now()}`,
            kind: 'event_cast',
            x: cpt.x,
            y: cpt.y,
            theme: getCardElementalTheme(cardObj).id,
            label: cardObj ? `${cardObj.name} → Retirement` : undefined,
          });
          soundEngine.playAbilityPulse();
        }
      }
    }
    if (!reduced && opp.retirementArea.length > prevOpp.retirementArea.length && spawned.every((s) => !s.id.startsWith('ret-slot-opp'))) {
      const retBox = toBox(oppRetirementElRef.current);
      if (retBox) {
        const cid = opp.retirementArea[opp.retirementArea.length - 1];
        const cardObj = cardDB.getCardById(cid);
        const isEvt = cardObj?.subtype === 'event';
        spawned.push({
          id: `ret-opp-${Date.now()}-${opp.retirementArea.length}`,
          kind: isEvt ? 'event' : 'retire',
          cardId: cid,
          from: isEvt ? oppHandBox : centerFallback,
          to: retBox,
        });
        if (isEvt) {
          const cpt = boxCenter(retBox);
          spawnedVfx.push({
            id: `vfx-event-opp-${Date.now()}`,
            kind: 'event_cast',
            x: cpt.x,
            y: cpt.y,
            theme: getCardElementalTheme(cardObj).id,
            label: cardObj ? `${cardObj.name} → Retirement` : undefined,
          });
          soundEngine.playAbilityPulse();
        }
      }
    }

    // 5. Contact Clash Column Resolution Lunge, Impact Burst & Unopposed Promotion/Intervene
    const newLogs = gameState.log.slice(prev.log.length);
    const contactWasActive = prev.phase === 'CONTACT' && prev.contact;
    if (contactWasActive) {
      ([0, 1, 2] as const).forEach((col) => {
        const wasResolved = prev.contact?.resolvedColumns[col];
        const nowResolved =
          gameState.contact?.resolvedColumns[col] ||
          (prev.contact?.currentColumn === col && gameState.phase !== 'CONTACT');
        if (!wasResolved && nowResolved) {
          const myContactSlot = getContactSlotForPlayer(prev, mySeatIndex, col);
          const oppContactSlot = getContactSlotForPlayer(prev, oppSeatIndex, col);
          const prevMyC = prevMe.adventureSlots[myContactSlot];
          const prevOppC = prevOpp.adventureSlots[oppContactSlot];
          if (prevMyC && prevOppC) {
            const myStillHere = Boolean(me.adventureSlots[myContactSlot]?.uid === prevMyC.uid);
            const oppStillHere = Boolean(opp.adventureSlots[oppContactSlot]?.uid === prevOppC.uid);
            if (myStillHere) nextClashAnims[`me-${myContactSlot}`] = oppStillHere ? 'lunge-up' : 'lunge-up';
            if (oppStillHere) nextClashAnims[`opp-${oppContactSlot}`] = myStillHere ? 'lunge-down' : 'lunge-down';
            if (myStillHere && !oppStillHere) soundEngine.playImpactHit(true);
            else if (!myStillHere && oppStillHere) soundEngine.playImpactHit(false);

            const myBox = toBox(mySlotElRefs.current[myContactSlot]);
            const oppBox = toBox(oppSlotElRefs.current[oppContactSlot]);
            if (myBox && oppBox) {
              const cx = (myBox.left + myBox.width / 2 + oppBox.left + oppBox.width / 2) / 2;
              const cy = (myBox.top + oppBox.top + oppBox.height) / 2;
              spawnedVfx.push({
                id: `vfx-clash-${Date.now()}-${col}`,
                kind: 'contact_clash',
                x: cx,
                y: cy,
                theme: getCardElementalTheme(cardDB.getCardById(prevMyC.cardId)).id,
                secondaryTheme: getCardElementalTheme(cardDB.getCardById(prevOppC.cardId)).id,
                label: 'Contact!',
              });
            }
          }
        }
      });
    }

    // Story Stage Promotion or Plan Intervene VFX
    if (me.storyStage > prevMe.storyStage) {
      nextStoryPulse = 'me';
      const box = toBox(myStoryZoneElRef.current);
      if (box) {
        const pt = boxCenter(box);
        spawnedVfx.push({
          id: `vfx-promote-me-${Date.now()}`,
          kind: 'story_promote',
          x: pt.x,
          y: pt.y,
          theme: 'harmony',
          label: `Stage ${STAGE_LABELS[me.storyStage]}!`,
        });
      }
    } else if (opp.plans.length < prevOpp.plans.length && opp.storyStage === prevOpp.storyStage) {
      nextStoryPulse = 'opp';
      const box = toBox(oppStoryZoneElRef.current);
      if (box) {
        const pt = boxCenter(box);
        spawnedVfx.push({
          id: `vfx-intervene-opp-${Date.now()}`,
          kind: 'plan_intervene',
          x: pt.x,
          y: pt.y,
          label: 'Plan Cleared!',
        });
      }
    }

    if (opp.storyStage > prevOpp.storyStage) {
      nextStoryPulse = 'opp';
      soundEngine.playStoryPromote();
      const box = toBox(oppStoryZoneElRef.current);
      if (box) {
        const pt = boxCenter(box);
        spawnedVfx.push({
          id: `vfx-promote-opp-${Date.now()}`,
          kind: 'story_promote',
          x: pt.x,
          y: pt.y,
          theme: 'celestial',
          label: `Rival Stage ${STAGE_LABELS[opp.storyStage]}!`,
        });
      }
    } else if (me.plans.length < prevMe.plans.length && me.storyStage === prevMe.storyStage) {
      nextStoryPulse = 'me';
      const box = toBox(myStoryZoneElRef.current);
      if (box) {
        const pt = boxCenter(box);
        spawnedVfx.push({
          id: `vfx-intervene-me-${Date.now()}`,
          kind: 'plan_intervene',
          x: pt.x,
          y: pt.y,
          label: 'Plan Intervened!',
        });
      }
    }

    // Scene Explore / Inspo Boost / Activated Ability Sparkle
    const hasEffectTrigger = newLogs.some(
      (l) =>
        l.kind === 'effect' ||
        l.text.includes('Explore') ||
        l.text.includes('Inspo Boost') ||
        l.text.includes('activated')
    );
    if (hasEffectTrigger && spawnedVfx.length === 0) {
      const mySceneChanged = me.sceneArea.some(
        (sc, idx) =>
          prevMe.sceneArea[idx]?.tapped !== sc.tapped || prevMe.sceneArea[idx]?.faceUp !== sc.faceUp
      );
      const targetBox = mySceneChanged
        ? toBox(mySceneRowElRef.current)
        : toBox(oppSceneRowElRef.current);
      if (targetBox) {
        const pt = boxCenter(targetBox);
        spawnedVfx.push({
          id: `vfx-scene-${Date.now()}`,
          kind: 'ability_pulse',
          x: pt.x,
          y: pt.y,
          theme: 'harmony',
        });
        soundEngine.playAbilityPulse();
      }
    }

    if (flashSet.size > 0) {
      setFlashedSlots(flashSet);
      timeouts.push(window.setTimeout(() => setFlashedSlots(new Set()), 650));
    }

    if (Object.keys(nextClashAnims).length > 0) {
      setSlotClashAnims(nextClashAnims);
      timeouts.push(window.setTimeout(() => setSlotClashAnims({}), 380));
    }

    if (nextStoryPulse) {
      setStoryPulseOwner(nextStoryPulse);
      timeouts.push(window.setTimeout(() => setStoryPulseOwner(null), 680));
    }

    if (spawned.length > 0) {
      setFlyingAnimations((curr) => [...curr.slice(-6), ...spawned]);
      timeouts.push(
        window.setTimeout(() => {
          const spawnedIds = new Set(spawned.map((s) => s.id));
          setFlyingAnimations((curr) => curr.filter((x) => !spawnedIds.has(x.id)));
        }, 480)
      );
    }

    if (spawnedVfx.length > 0) {
      setVfxEvents((curr) => [...curr.slice(-5), ...spawnedVfx]);
      timeouts.push(
        window.setTimeout(() => {
          const vfxIds = new Set(spawnedVfx.map((v) => v.id));
          setVfxEvents((curr) => curr.filter((x) => !vfxIds.has(x.id)));
        }, 720)
      );
    }

    // 6. Turn Change & Duel Herald Tabletop Banner
    const enteredPlayFromMulligan = prev.phase === 'MULLIGAN' && gameState.phase !== 'MULLIGAN';
    const turnSwitched = prev.activePlayer !== gameState.activePlayer || prev.turnNumber !== gameState.turnNumber;
    if ((enteredPlayFromMulligan || turnSwitched) && gameState.phase !== 'MULLIGAN' && gameState.phase !== 'GAME_OVER') {
      const isMine = gameState.activePlayer === mySeatIndex;
      if (isMine) soundEngine.playTurnStart();
      const bannerId = Date.now();
      setTurnBanner({
        id: bannerId,
        title: enteredPlayFromMulligan
          ? `Duel Begins! · ${isMine ? 'Your Turn' : `${opp.name}'s Turn`}`
          : isMine
            ? `Your Turn · Turn ${gameState.turnNumber}`
            : `${opp.name}'s Turn · Turn ${gameState.turnNumber}`,
        subtitle:
          gameState.turnNumber <= 2
            ? gameState.turnNumber === 1
              ? 'Turn 1: Skips Draw & Contact Phase'
              : 'Turn 2: Draw & Add Scene (Skips Contact Phase)'
            : isMine
              ? 'Draw Card & Play Scenes / Characters / Events / Items'
              : 'Rival planning phase...',
        isMine,
      });
      timeouts.push(
        window.setTimeout(() => {
          setTurnBanner((cur) => (cur?.id === bannerId ? null : cur));
        }, 1850)
      );
    }

    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, [gameState, mySeatIndex, oppSeatIndex, me, opp, oppSleeveId, save.settings.reducedMotion]);

  const secondStarter: 0 | 1 = gameState.startingPlayer === 0 ? 1 : 0;
  const actingSeat: 0 | 1 =
    gameState.phase === 'MULLIGAN'
      ? !gameState.mulliganState[gameState.startingPlayer].completed
        ? gameState.startingPlayer
        : !gameState.mulliganState[secondStarter].completed
          ? secondStarter
          : gameState.startingPlayer
      : gameState.pendingDecision
        ? gameState.pendingDecision.playerIndex
        : gameState.phase === 'CONTACT' && gameState.contact?.awaitingInspoBoostDecision
          ? gameState.contact.inspoBoostActivePlayer
          : gameState.activePlayer;

  const isMyTurnToAct =
    !isSpectator && gameState.phase !== 'GAME_OVER' && actingSeat === mySeatIndex;

  const legalActions = useMemo(
    () => (isMyTurnToAct ? getLegalActions(gameState, mySeatIndex) : []),
    [gameState, isMyTurnToAct, mySeatIndex]
  );

  const activeLesson = useMemo(() => {
    if (!isTutorialMatch) return 1;
    if (manualLessonOverride !== null) return manualLessonOverride;
    return computeTutorialLessonFromState(gameState, userAckLesson1);
  }, [isTutorialMatch, manualLessonOverride, gameState, userAckLesson1]);

  const reportedTutorialLessonsRef = useRef<Set<number>>(new Set());
  const onTutorialLessonCompletedRef = useRef(onTutorialLessonCompleted);
  onTutorialLessonCompletedRef.current = onTutorialLessonCompleted;

  // Record tutorial lesson milestones automatically (deduplicated per lesson to avoid re-render loops)
  useEffect(() => {
    const cb = onTutorialLessonCompletedRef.current;
    if (!isTutorialMatch || !cb) return;
    if (activeLesson > 1 && !reportedTutorialLessonsRef.current.has(activeLesson - 1)) {
      reportedTutorialLessonsRef.current.add(activeLesson - 1);
      cb(activeLesson - 1);
    }
    if (
      gameState.phase === 'GAME_OVER' &&
      gameState.winnerIndex === mySeatIndex &&
      !reportedTutorialLessonsRef.current.has(8)
    ) {
      reportedTutorialLessonsRef.current.add(8);
      cb(8);
    }
  }, [isTutorialMatch, activeLesson, gameState.phase, gameState.winnerIndex, mySeatIndex]);

  useEffect(() => {
    if (!isMyTurnToAct || gameState.phase !== 'MAIN') {
      setSelectedHandIdx(null);
      setDraggedHandIdx(null);
      setHoverDropTarget(null);
    }
  }, [isMyTurnToAct, gameState.phase]);

  const describeActionForUndo = (action: GameAction): string => {
    if (action.type === 'PLAY_CHARACTER') {
      const c = cardDB.getCardById(action.cardId);
      return `Play ${c?.name ?? 'Character'} (Lane ${action.slotIndex + 1})`;
    }
    if (action.type === 'PLAY_ITEM') {
      const c = cardDB.getCardById(action.cardId);
      return `Attach ${c?.name ?? 'Item'}`;
    }
    if (action.type === 'PLAY_EVENT') {
      const c = cardDB.getCardById(action.cardId);
      return `Cast ${c?.name ?? 'Event'}`;
    }
    if (action.type === 'ACTIVATE_ITEM') return 'Activate Item';
    if (action.type === 'RESOLVE_DECISION') return 'Effect Choice';
    if (action.type === 'ADVANCE_PHASE') return 'End Main Phase';
    if (action.type === 'EXPLORE_SCENE') return 'Explore Scene';
    if (action.type === 'INSPO_BOOST') return 'Inspo Boost';
    if (action.type === 'PASS_INSPO_BOOST') return 'Pass Inspo Boost';
    if (action.type === 'CHOOSE_UNOPPOSED') return action.choice === 'PROMOTE' ? 'Promote Story' : 'Intervene Plan';
    return action.type.replace(/_/g, ' ');
  };

  const handleSelectTourZone = (zoneId: TutorialTourZoneId) => {
    soundEngine.playClick();
    setLastTouredZoneId(zoneId);
    setTouredZones((prev) => (prev.includes(zoneId) ? prev : [...prev, zoneId]));
    setIllegalNotice(null);
  };

  const dispatchAction = (action: GameAction) => {
    if (isSpectator || gameState.phase === 'GAME_OVER') return;

    if (isTutorialMatch && showTutorialCoach) {
      const validation = validateTutorialGuidedAction(gameState, activeLesson, action, {
        touredAllZones: TUTORIAL_TOUR_ZONES.every((z) => touredZones.includes(z.id)) || userAckLesson1,
        inspectedOpeningCard,
        profile: tutorialDeckProfile,
      });
      if (!validation.allowed) {
        if (validation.friendlyMessage) {
          setIllegalNotice(validation.friendlyMessage);
        }
        return;
      }
    }

    setIllegalNotice(null);
    setManualLessonOverride(null);
    setShowTutorialHint(false);

    if (action.type === 'PLAY_CHARACTER' || action.type === 'PLAY_EVENT' || action.type === 'PLAY_ITEM') {
      soundEngine.playCardPlay();
    } else if (action.type === 'INSPO_BOOST' || action.type === 'RESOLVE_CONTACT_COLUMN') {
      soundEngine.playContactClash();
    } else if (action.type === 'CHOOSE_UNOPPOSED' && action.choice === 'PROMOTE') {
      soundEngine.playStoryPromote();
    } else {
      soundEngine.playClick();
    }

    setSelectedHandIdx(null);
    setDraggedHandIdx(null);
    setHoverDropTarget(null);

    if (isOnlinePvp && onSendOnlineAction) {
      onSendOnlineAction(action);
      return;
    }

    if (action.type !== 'CONCEDE' && action.type !== 'MULLIGAN_DECISION') {
      const snapshot = structuredClone(gameState);
      const label = describeActionForUndo(action);
      setUndoStack((prev) => [...prev, { state: snapshot, label }].slice(-3));
    }

    setGameState((prev) => applyAction(prev, action));
  };

  const handleJumpToLesson = (lessonNum: number) => {
    soundEngine.playClick();
    const fresh = createTutorialMatchAtLesson(
      lessonNum,
      save.avatar.name,
      activePlayerDeck,
      save.activeSleeveId
    );
    setGameState(fresh);
    setUndoStack([]);
    setSelectedHandIdx(null);
    setIllegalNotice(null);
    setReportedResult(false);
    setShowTutorialCoach(true);
    setShowTutorialHint(false);
    setTouredZones(lessonNum >= 2 ? TUTORIAL_TOUR_ZONES.map((z) => z.id) : []);
    setLastTouredZoneId(null);
    setInspectedOpeningCard(lessonNum >= 3);
    setUserAckLesson1(lessonNum >= 2);
    setManualLessonOverride(lessonNum === 1 ? 1 : null);
  };

  const handleUndoMove = () => {
    if (isOnlinePvp || gameState.phase === 'GAME_OVER' || undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    soundEngine.playClick();
    setUndoStack((prev) => prev.slice(0, -1));
    setSelectedHandIdx(null);
    setDraggedHandIdx(null);
    setHoverDropTarget(null);
    setIllegalNotice(null);
    setGameState(prevSnapshot.state);
  };

  // Automated AI Turn + AI Mulligan + AI PendingDecision Loop
  useEffect(() => {
    if (isOnlinePvp || paused || !diceDismissed || gameState.phase === 'GAME_OVER') return;

    // 1. Handle AI Mulligan sequentially (only when actingSeat === oppSeatIndex)
    if (gameState.phase === 'MULLIGAN') {
      if (opp.isAI && actingSeat === oppSeatIndex && !gameState.mulliganState[oppSeatIndex].completed) {
        const timer = window.setTimeout(() => {
          const aiAct = isTutorialMatch
            ? chooseScriptedTutorialOpponentAction(gameState)
            : chooseAIAction(gameState, oppSeatIndex);
          if (aiAct) setGameState((prev) => applyAction(prev, aiAct));
        }, 450);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    // 2. Normal Turn & PendingDecision AI loop
    const actor = gameState.players[actingSeat];
    if (!actor.isAI) return;

    const reduced = save.settings.reducedMotion;
    const lastLog = gameState.log[gameState.log.length - 1];
    let delayMs = reduced ? 600 : isTutorialMatch ? 950 : 1150;
    if (gameState.pendingDecision) {
      delayMs = reduced ? 450 : 800;
    } else if (gameState.phase === 'CONTACT') {
      delayMs = reduced ? 700 : 1350;
    } else if (lastLog?.kind === 'phase') {
      delayMs = reduced ? 650 : 1250;
    }

    const timer = window.setTimeout(() => {
      const aiAction = isTutorialMatch
        ? chooseScriptedTutorialOpponentAction(gameState)
        : chooseAIAction(gameState, actingSeat);
      if (aiAction) {
        if (aiAction.type === 'PLAY_CHARACTER' || aiAction.type === 'PLAY_EVENT' || aiAction.type === 'PLAY_ITEM') {
          soundEngine.playCardPlay();
        } else if (aiAction.type === 'CHOOSE_UNOPPOSED' && aiAction.choice === 'PROMOTE') {
          soundEngine.playStoryPromote();
        } else if (
          aiAction.type === 'INSPO_BOOST' ||
          aiAction.type === 'RESOLVE_CONTACT_COLUMN' ||
          (aiAction.type === 'CHOOSE_UNOPPOSED' && aiAction.choice === 'INTERVENE')
        ) {
          soundEngine.playContactClash();
        } else {
          soundEngine.playClick();
        }
        setGameState((prev) => applyAction(prev, aiAction));
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    gameState,
    actingSeat,
    opp.isAI,
    oppSeatIndex,
    isOnlinePvp,
    paused,
    diceDismissed,
    isTutorialMatch,
    save.settings.reducedMotion,
  ]);

  // Trigger match reward hook once when GAME_OVER is reached
  useEffect(() => {
    if (isSpectator) return;
    if (gameState.phase === 'GAME_OVER' && gameState.winnerIndex !== null && !reportedResult) {
      setReportedResult(true);
      const won = gameState.winnerIndex === mySeatIndex;
      if (won) soundEngine.playVictory();
      else soundEngine.playDefeat();
      const resolvedChallengeDifficulty: PlayerSaveState['campaignDifficulty'] =
        challengeDifficulty ??
        (opp.aiDifficulty === 'Expert'
          ? 'Expert'
          : opp.aiDifficulty === 'Advanced'
            ? 'Hard'
            : opp.aiDifficulty === 'Beginner'
              ? 'Story'
              : 'Normal');
      onMatchFinished(
        {
          matchId: gameState.matchId,
          timestamp: Date.now(),
          mode: gameState.mode,
          opponentName: opp.name,
          difficulty: opp.aiDifficulty,
          challengeDifficulty: resolvedChallengeDifficulty,
          won,
          turns: gameState.turnNumber,
          playerStoryStage: me.storyStage,
          opponentStoryStage: opp.storyStage,
          playerMainCharacterId: me.mainCharacterId,
          opponentMainCharacterId: opp.mainCharacterId,
          winReason: gameState.winReason || 'Match concluded.',
        },
        opponentNpcId
      );
    }
  }, [
    gameState,
    mySeatIndex,
    opp.name,
    opp.aiDifficulty,
    challengeDifficulty,
    me.storyStage,
    opp.storyStage,
    opponentNpcId,
    onMatchFinished,
    reportedResult,
  ]);

  const myHarmonyAvailable = me.sceneArea.filter((s) => !s.tapped).length;
  const oppHarmonyAvailable = opp.sceneArea.filter((s) => !s.tapped).length;

  const activeHandIdx = draggedHandIdx ?? selectedHandIdx;
  const selectedHandCardId = selectedHandIdx !== null ? me.hand[selectedHandIdx] : null;
  const selectedHandCard = selectedHandCardId ? cardDB.getCardById(selectedHandCardId) : null;
  const activeHandCardId = activeHandIdx !== null ? me.hand[activeHandIdx] : null;
  const activeHandCard = activeHandCardId ? cardDB.getCardById(activeHandCardId) : null;

  const legalSlotsForSelectedChar = new Set<number>(
    activeHandIdx !== null
      ? legalActions
          .filter((a): a is Extract<GameAction, { type: 'PLAY_CHARACTER' }> => a.type === 'PLAY_CHARACTER' && a.handIndex === activeHandIdx)
          .map((a) => a.slotIndex)
      : []
  );

  const legalItemActionsForSelected =
    activeHandIdx !== null
      ? legalActions.filter(
          (a): a is Extract<GameAction, { type: 'PLAY_ITEM' }> => a.type === 'PLAY_ITEM' && a.handIndex === activeHandIdx
        )
      : [];

  const legalSlotsForSelectedItem = new Set<number>(legalItemActionsForSelected.map((a) => a.targetSlot));

  const targetedEventActionsForSelected =
    activeHandIdx !== null
      ? legalActions.filter(
          (a): a is Extract<GameAction, { type: 'PLAY_EVENT' }> =>
            a.type === 'PLAY_EVENT' && a.handIndex === activeHandIdx && a.targetSlot !== undefined
        )
      : [];

  const selectedEventAction =
    activeHandIdx !== null
      ? legalActions.find(
          (a): a is Extract<GameAction, { type: 'PLAY_EVENT' }> =>
            a.type === 'PLAY_EVENT' && a.handIndex === activeHandIdx && a.targetSlot === undefined
        )
      : undefined;

  const advanceAction = legalActions.find((a) => a.type === 'ADVANCE_PHASE');
  const resolveColAction = legalActions.find((a) => a.type === 'RESOLVE_CONTACT_COLUMN');
  const passBoostAction = legalActions.find((a) => a.type === 'PASS_INSPO_BOOST');
  const promoteAction = legalActions.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'PROMOTE');
  const interveneAction = legalActions.find((a) => a.type === 'CHOOSE_UNOPPOSED' && a.choice === 'INTERVENE');

  const activeBoardDecision =
    gameState.pendingDecision && isBoardTargetingDecision(gameState.pendingDecision, mySeatIndex)
      ? gameState.pendingDecision
      : null;

  const selectBoardDecisionOption = (optionId: string) => {
    if (!activeBoardDecision) return;
    dispatchAction({
      type: 'RESOLVE_DECISION',
      playerIndex: mySeatIndex,
      decisionId: activeBoardDecision.id,
      optionId,
    });
  };

  const oppSceneDecisionOptions =
    activeBoardDecision?.kind === 'CHOOSE_SCENE_TARGET'
      ? activeBoardDecision.options.filter((o) => o.ownerIndex === oppSeatIndex)
      : [];
  const mySceneDecisionOptions =
    activeBoardDecision?.kind === 'CHOOSE_SCENE_TARGET'
      ? activeBoardDecision.options.filter((o) => o.ownerIndex === mySeatIndex)
      : [];
  const oppPlanDecisionOptions =
    activeBoardDecision?.kind === 'CHOOSE_PLAN_TARGET'
      ? activeBoardDecision.options.filter((o) => o.ownerIndex === oppSeatIndex)
      : [];
  const myPlanDecisionOptions =
    activeBoardDecision?.kind === 'CHOOSE_PLAN_TARGET'
      ? activeBoardDecision.options.filter((o) => o.ownerIndex === mySeatIndex)
      : [];

  const latestLogEntry = gameState.log[gameState.log.length - 1];

  const tutorialHint = useMemo(() => {
    if (gameState.phase === 'GAME_OVER') return null;
    if (gameState.phase === 'CONTACT' && gameState.contact?.awaitingUnopposedChoice && isMyTurnToAct) {
      return 'Unopposed Lane: Intervene a rival Plan card to weaken defenses, or Promote your Story Stage toward Stage IV.';
    }
    if (gameState.phase === 'CONTACT' && gameState.contact?.awaitingInspoBoostDecision && isMyTurnToAct) {
      return 'Inspo Boost Window: Tap a face-up Ready Scene on your mat for +1 Inspiration, or Pass Inspo Boost.';
    }
    if (gameState.turnNumber <= 2 && isMyTurnToAct) {
      return gameState.turnNumber === 1
        ? 'Turn 1 Rule: First player begins with 1 face-down Starting Scene + 1 Turn-1 Scene and skips Draw & Contact.'
        : 'Turn 2 Rule: Second player draws 1 card, adds 1 face-up Scene, and skips Contact Phase (no Contact on Turns 1–2).';
    }
    if (gameState.phase === 'MAIN' && isMyTurnToAct && !selectedHandCard) {
      return 'Drag a highlighted card onto the mat (or tap to select), tap Ready Scenes to Explore, or Enter Contact.';
    }
    return null;
  }, [gameState, isMyTurnToAct, selectedHandCard]);

  const selectedEffCost = selectedHandCard ? getEffectiveHarmonyCost(selectedHandCard, gameState, mySeatIndex) : 0;
  const activeFocusZone = showTutorialCoach
    ? (dynamicTutorialLessons.find((l) => l.lessonNumber === activeLesson)?.focusZone ?? null)
    : null;
  const tutorialGuidance = useMemo(
    () =>
      isTutorialMatch && showTutorialCoach
        ? getTutorialContextualGuidance(gameState, activeLesson, tutorialDeckProfile, {
            mySeatIndex,
            isMyTurnToAct,
            selectedHandIdx,
            touredZones,
            inspectedOpeningCard,
          })
        : null,
    [
      isTutorialMatch,
      showTutorialCoach,
      gameState,
      activeLesson,
      tutorialDeckProfile,
      mySeatIndex,
      isMyTurnToAct,
      selectedHandIdx,
      touredZones,
      inspectedOpeningCard,
    ]
  );
  const isStep1TourActive = isTutorialMatch && showTutorialCoach && activeLesson === 1 && gameState.phase === 'MULLIGAN';
  const selectedPlayabilityReason =
    selectedHandCard && isMyTurnToAct ? getCardPlayabilityReason(selectedHandCard, gameState, mySeatIndex) : null;

  return (
    <div
      className={`mlp-playmat-root relative flex min-h-[calc(100vh-4.5rem)] flex-col overflow-hidden rounded-[22px] border-[3px] bg-[#6e4687] shadow-[0_20px_54px_rgba(32,12,48,0.68)] transition-colors duration-300 ${
        isMyTurnToAct
          ? 'border-[#f4d7ff] ring-2 ring-amber-300/75 shadow-[0_20px_60px_rgba(251,191,36,0.2)]'
          : 'border-[#92599d]'
      } ${save.settings.reducedMotion ? 'reduced-motion' : ''}`}
    >
      {/* Individual Player & Opponent Battle Playmat Surfaces (zero gameplay/layout changes) */}
      <MlpPlaymatSurface
        isMyTurn={isMyTurnToAct}
        playerPlaymatId={myPlaymatId}
        opponentPlaymatId={oppPlaymatId}
      />
      <ArenaAmbientMotes reducedMotion={save.settings.reducedMotion} />

      {/* Top Opponent Table Edge Rim */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/25 bg-[#2d1340]/88 px-3 py-1.5 backdrop-blur-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {opponentNpc && !isOnlinePvp ? (
            <NpcPortrait npc={opponentNpc} customImages={customImages} size="xs" />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-fuchsia-200/60 bg-[#5d2d7c] font-display text-sm font-bold text-white shadow">
              {opp.name[0]}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs font-bold text-white sm:text-[13px]">
              <span className="truncate">{opp.name}</span>
              <span className="text-fuchsia-300/50" aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums text-amber-300">
                Story {STAGE_LABELS[opp.storyStage]}/IV
              </span>
              <span className="text-fuchsia-300/50" aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums text-fuchsia-100">
                Harmony {oppHarmonyAvailable}/{opp.sceneArea.length}
              </span>
            </div>
            <div className="font-mono-num text-[10px] tabular-nums text-fuchsia-200/85">
              Hand {opp.hand.length} · Deck {opp.mainDeck.length} · Plans {opp.plans.length} · Retired {opp.retirementArea.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Rival Hand Mini Fan (Renders Rival's Equipped Sleeve) */}
          <div
            ref={oppHandFanElRef}
            className="hidden items-center gap-1 pr-2 sm:flex"
            title={`${opp.name} holds ${opp.hand.length} hidden card(s)`}
          >
            {Array.from({ length: Math.min(7, opp.hand.length) }).map((_, i) => (
              <CardBackMini
                key={i}
                sleeveId={oppSleeveId}
                className="-ml-2.5 first:ml-0 h-10 w-7 shadow"
              />
            ))}
            {opp.hand.length > 7 && (
              <span className="ml-1 font-mono-num text-[11px] font-semibold tabular-nums text-slate-300">
                +{opp.hand.length - 7}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowRulesModal(true)}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Rules</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTutorialCoach((v) => !v)}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              showTutorialCoach
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Guide</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-200 transition hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <ScrollText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Battle Log</span>
          </button>

          {spectatorCount > 0 && (
            <div
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 font-mono-num text-xs font-bold text-sky-200 whitespace-nowrap shrink-0"
              title={`${spectatorCount} spectator(s) watching live`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{spectatorCount}</span>
            </div>
          )}

          {isOnlinePvp && roomCode && allowSpectators && onOpenShareWatchLink && gameState.phase !== 'GAME_OVER' && (
            <button
              type="button"
              onClick={onOpenShareWatchLink}
              title="Share live spectator watch link with a friend"
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 whitespace-nowrap shrink-0"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Share Watch Link</span>
            </button>
          )}

          {isSpectator && (
            <button
              type="button"
              onClick={() => (onLeaveSpectate ? onLeaveSpectate() : onExitArena())}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Spectating · Leave</span>
            </button>
          )}

          {!isSpectator && isOnlinePvp && onToggleMatchChat && (
            <ChatToggleButton
              label="Match Chat"
              isOpen={matchChatOpen}
              unreadCount={matchChatUnreadCount}
              onClick={onToggleMatchChat}
            />
          )}

          {onToggleMusic && (
            <button
              type="button"
              onClick={onToggleMusic}
              title={save.settings.musicEnabled ? 'Mute Background Music' : 'Play Background Music'}
              aria-label={save.settings.musicEnabled ? 'Mute Background Music' : 'Play Background Music'}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                save.settings.musicEnabled
                  ? 'border-sky-400/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {save.settings.musicEnabled ? <Music className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{save.settings.musicEnabled ? 'Music On' : 'Music Off'}</span>
            </button>
          )}

          {!isSpectator && (
            <button
              type="button"
              onClick={() => setPaused(true)}
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition hover:bg-white/10"
              aria-label="Pause Match"
            >
              <Pause className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Read-Only Spectator Notice Strip */}
      {isSpectator && (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/30 bg-sky-950/70 px-3.5 py-1.5 text-[11px] text-sky-100">
          <div className="flex items-center gap-2">
            <Eye className="h-3.5 w-3.5 text-sky-300 shrink-0" />
            <span>
              <strong className="text-white">Live Spectator Mode (Read-Only):</strong> Watching{' '}
              <span className="font-semibold text-amber-200">{me.name}</span> vs{' '}
              <span className="font-semibold text-fuchsia-200">{opp.name}</span>. Private hands &amp; face-down plans are hidden.
            </span>
          </div>
          <span className="font-mono-num text-[10px] text-sky-300">Room {roomCode ?? 'LIVE'}</span>
        </div>
      )}

      {/* Opponent Disconnect Grace Countdown Banner */}
      {!isSpectator && isOnlinePvp && !opponentConnected && gameState.phase !== 'GAME_OVER' && (
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/40 bg-amber-950/80 px-3.5 py-1.5 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Wifi className="h-3.5 w-3.5 text-amber-300 animate-pulse shrink-0" />
            <span>
              <strong>{opp.name}</strong> disconnected — waiting for reconnection
              {reconnectSecondsLeft !== null ? ` (${reconnectSecondsLeft}s grace window remaining)` : '…'}
            </span>
          </div>
          <span className="font-mono-num text-[10px] text-amber-200">Auto-forfeit if timer expires</span>
        </div>
      )}

      {/* Non-destructive Online PvP Reconnection Status Bar */}
      {isOnlinePvp && (mpStatus === 'connecting' || mpStatus === 'reconnecting' || mpStatus === 'error' || mpStatus === 'disconnected' || mpStatus === 'server_unavailable') && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-950/75 px-3.5 py-2 text-xs text-amber-100 shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <Wifi className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="truncate font-medium">
              {mpDetail || (mpStatus === 'connecting' || mpStatus === 'reconnecting' ? 'Reconnecting to active match...' : 'Connection to match server interrupted.')}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onRetryConnection && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="min-h-[32px] rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
              >
                Retry Connection
              </button>
            )}
            {onReportConnectionIssue && (
              <button
                type="button"
                onClick={onReportConnectionIssue}
                className="min-h-[32px] rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-white/10"
              >
                Diagnostics
              </button>
            )}
          </div>
        </div>
      )}

      {/* Non-blocking Turn Transition Banner */}
      {turnBanner && (
        <div
          key={turnBanner.id}
          className="animate-turn-banner pointer-events-none fixed inset-x-0 top-16 z-30 mx-auto flex max-w-md justify-center px-4"
        >
          <div
            className={`rounded-xl border-2 px-5 py-2 text-center shadow-2xl backdrop-blur-md ${
              turnBanner.isMine
                ? 'border-emerald-300/75 bg-[#0e2630]/95 text-emerald-100'
                : 'border-rose-300/65 bg-[#251127]/95 text-rose-100'
            }`}
          >
            <div className="font-display text-sm font-bold tracking-wide">{turnBanner.title}</div>
            <div className="text-[11px] opacity-85">{turnBanner.subtitle}</div>
          </div>
        </div>
      )}

      {showTutorialCoach && isTutorialMatch && (
        <BattleTutorialCoach
          activeLesson={activeLesson}
          completedLessons={save.tutorialLessonsCompleted ?? []}
          lessons={dynamicTutorialLessons}
          deckProfile={tutorialDeckProfile}
          guidance={tutorialGuidance}
          touredZones={touredZones}
          lastTouredZoneId={lastTouredZoneId}
          showHint={showTutorialHint}
          gameState={gameState}
          mySeatIndex={mySeatIndex}
          isMyTurnToAct={isMyTurnToAct}
          illegalNotice={illegalNotice}
          onToggleHint={() => setShowTutorialHint((v) => !v)}
          onSelectTourZone={handleSelectTourZone}
          onAckLesson1={() => {
            setTouredZones(TUTORIAL_TOUR_ZONES.map((z) => z.id));
            setUserAckLesson1(true);
            setManualLessonOverride(null);
            setShowTutorialHint(false);
            onTutorialLessonCompleted?.(1);
          }}
          onJumpToLesson={handleJumpToLesson}
          onRestartTutorial={() => handleJumpToLesson(1)}
          onDismiss={() => setShowTutorialCoach(false)}
          onOpenRules={() => setShowRulesModal(true)}
          onClearIllegalNotice={() => setIllegalNotice(null)}
        />
      )}

      {/* Playmat Surface + Optional Docked Match Chat */}
      <div className="relative z-10 flex flex-1 flex-col lg:flex-row lg:items-stretch">
        <div className="mx-auto flex w-full max-w-[1260px] min-w-0 flex-1 flex-col justify-between gap-1.5 px-2 py-2 sm:gap-2 sm:px-3.5 sm:py-2.5 lg:px-5">
        {/* RIVAL SUPPORT BAND (Single unified horizontal row on lg+; compact 2-strip mirrored row on mobile/tablet — ZERO duplicate refs) */}
        <section
          aria-label="Rival Battlefield Zones"
          className="grid grid-cols-[54px_minmax(0,1fr)_54px] items-stretch gap-1.5 sm:grid-cols-[72px_minmax(0,1fr)_72px] sm:gap-2 lg:grid-cols-[auto_auto_minmax(0,1.55fr)_minmax(0,1fr)_auto_auto]"
        >
          <div className="order-1 lg:order-1">
            <MainDeckPileSlot
              mainDeckCount={opp.mainDeck.length}
              sleeveId={oppSleeveId}
              isOpponent
              compact
              deckRef={oppDeckElRef}
              onOpenDeckZoneInfo={(zone) => setDeckZoneInfoModal({ owner: 'opp', zone })}
            />
          </div>

          <div className="order-2 min-w-0 lg:order-4">
            <SceneMatRow
              scenes={opp.sceneArea}
              isPlayer={false}
              compact
              sleeveId={oppSleeveId}
              customImages={customImages}
              sceneDecisionOptions={oppSceneDecisionOptions}
              sceneRowRef={oppSceneRowElRef}
              onSelectDecisionOption={selectBoardDecisionOption}
              onInspectCard={onInspectCard}
            />
          </div>

          <div className="order-3 lg:order-2">
            <SceneDeckPileSlot
              sceneDeckCount={opp.sceneDeck.length}
              sleeveId={oppSleeveId}
              isOpponent
              compact
              onOpenDeckZoneInfo={(zone) => setDeckZoneInfoModal({ owner: 'opp', zone })}
            />
          </div>

          <div className="order-4 lg:order-5">
            <RetirementPileSlot
              retirementIds={opp.retirementArea}
              customImages={customImages}
              isOpponent
              compact
              retirementRef={oppRetirementElRef}
              onInspectCard={onInspectCard}
              onOpenRetirementPile={() => setRetirementModalOwner('opp')}
            />
          </div>

          <div
            onClick={isStep1TourActive ? () => handleSelectTourZone('opponent_story') : undefined}
            className={`relative order-5 min-w-0 lg:order-3 ${
              isStep1TourActive
                ? touredZones.includes('opponent_story')
                  ? 'cursor-pointer rounded-xl ring-2 ring-emerald-400/90'
                  : 'cursor-pointer rounded-xl ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                : ''
            }`}
          >
            {isStep1TourActive && !touredZones.includes('opponent_story') && (
              <div className="pointer-events-none absolute -top-2.5 right-2 z-20 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                Click: Rival Story &amp; Plans
              </div>
            )}
            <StoryPlansMatZone
              storyDeckIds={opp.storyDeckIds}
              storyStage={opp.storyStage}
              plans={opp.plans}
              sleeveId={oppSleeveId}
              customImages={customImages}
              isOpponent
              compact
              zoneRef={oppStoryZoneElRef}
              pulseEffect={storyPulseOwner === 'opp'}
              planDecisionOptions={oppPlanDecisionOptions}
              onSelectDecisionOption={selectBoardDecisionOption}
              onInspect={(card) => {
                if (isStep1TourActive) handleSelectTourZone('opponent_story');
                else onInspectCard(card);
              }}
            />
          </div>

          <div className="order-6 lg:order-6">
            <MainCharacterMatSlot
              card={oppMcCard}
              customImages={customImages}
              sideLabel="Rival MC"
              isOpponent
              compact
              isActiveTurn={actingSeat === oppSeatIndex}
              onInspect={onInspectCard}
            />
          </div>
        </section>

        {/* CENTER CONTESTED ADVENTURE AREA (Printed Physical Playmat Filigree Slots — 3 Rival vs 3 Player Lanes) */}
        <section
          ref={centerArenaElRef}
          aria-label="Adventure Area"
          className={`relative rounded-2xl px-1.5 py-1.5 transition sm:px-3 sm:py-2 ${
            activeFocusZone === 'hand_lanes'
              ? 'bg-white/12 ring-2 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
              : ''
          }`}
        >
          {/* Authentic Playmat Printed Header + Subtle Live Table Cue */}
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <span className="mlp-playmat-label shrink-0 font-display text-xs font-extrabold tracking-wide sm:text-sm">
                Adventure Area
              </span>
              {latestLogEntry && (
                <>
                  <span className="text-white/55" aria-hidden="true">·</span>
                  <span
                    className="truncate text-[10.5px] font-semibold text-white/95 drop-shadow-[0_1px_1px_rgba(58,20,76,0.9)]"
                    title={latestLogEntry.text}
                  >
                    {latestLogEntry.text}
                  </span>
                </>
              )}
            </div>
            <span className="mlp-playmat-label shrink-0 font-mono-num text-[9.5px] font-bold tabular-nums sm:text-[10px]">
              {activeBoardDecision
                ? 'Click a glowing target on the mat'
                : activeHandCard?.subtype === 'event' && selectedEventAction
                  ? 'Use Event Cast Zone below (Events move to Retirement)'
                  : targetedEventActionsForSelected.length > 0
                    ? 'Pick or drop onto a highlighted Character'
                    : legalSlotsForSelectedItem.size > 0
                      ? 'Pick or drop onto an eligible Character'
                      : gameState.phase === 'CONTACT'
                        ? gameState.activePlayer === mySeatIndex
                          ? `Resolving Lane ${(gameState.contact?.currentColumn ?? 0) + 1}`
                          : `Resolving Rival Lane ${(gameState.contact?.currentColumn ?? 0) + 1}`
                        : '3 Contested Character Lanes'}
            </span>
          </div>

          <div
            data-adventure-lanes-grid="authoritative"
            data-opponent-lanes-mirrored={isMirroredNpcBattle(gameState) ? 'true' : 'false'}
            className="mx-auto grid w-full max-w-[440px] grid-cols-3 gap-2 sm:max-w-[520px] sm:gap-4 lg:max-w-[560px] lg:gap-5"
          >
            {getLaneDisplayOrderForPerspective(mySeatIndex).map((colIdx) => {
              const laneMeta = getLaneMeta(colIdx);
              const oppColIdx = getOpposingLaneIndex(colIdx, gameState);
              const oppLaneMeta = getLaneMeta(oppColIdx);
              const oppChar = opp.adventureSlots[oppColIdx];
              const oppCard = oppChar ? cardDB.getCardById(oppChar.cardId) : null;
              const oppInsp = oppChar ? getEffectiveInspiration(oppChar, oppColIdx, gameState, oppSeatIndex) : null;

              const myChar = me.adventureSlots[colIdx];
              const myCard = myChar ? cardDB.getCardById(myChar.cardId) : null;
              const myInsp = myChar ? getEffectiveInspiration(myChar, colIdx, gameState, mySeatIndex) : null;

              const activeContactColumn = gameState.activePlayer === mySeatIndex ? colIdx : oppColIdx;
              const isContestedColumn =
                gameState.phase === 'CONTACT' && gameState.contact?.currentColumn === activeContactColumn;
              const isResolvedColumn = Boolean(
                gameState.phase === 'CONTACT' && gameState.contact?.resolvedColumns[activeContactColumn]
              );
              const canDropCharHere = legalSlotsForSelectedChar.has(colIdx);
              const canAdornItemHere = legalSlotsForSelectedItem.has(colIdx);
              const myEventTargetAction = targetedEventActionsForSelected.find(
                (a) => a.targetOwner === mySeatIndex && a.targetSlot === colIdx
              );
              const oppEventTargetAction = targetedEventActionsForSelected.find(
                (a) => a.targetOwner === oppSeatIndex && a.targetSlot === oppColIdx
              );
              const oppDecisionOpt =
                activeBoardDecision?.kind === 'CHOOSE_TARGET_SLOT'
                  ? activeBoardDecision.options.find((o) => o.ownerIndex === oppSeatIndex && o.slotIndex === oppColIdx)
                  : undefined;
              const myDecisionOpt =
                activeBoardDecision?.kind === 'CHOOSE_TARGET_SLOT'
                  ? activeBoardDecision.options.find((o) => o.ownerIndex === mySeatIndex && o.slotIndex === colIdx)
                  : undefined;
              const myEmptySlotDecisionOpt =
                activeBoardDecision?.kind === 'CHOOSE_EMPTY_SLOT'
                  ? activeBoardDecision.options.find((o) => o.slotIndex === colIdx)
                  : undefined;
              const isHoveringSlot = hoverDropTarget === colIdx;
              const isHoveringOppSlot = hoverDropTarget === `opp-${oppColIdx}`;
              const activateActions = legalActions.filter(
                (a): a is Extract<GameAction, { type: 'ACTIVATE_CHARACTER' }> =>
                  a.type === 'ACTIVATE_CHARACTER' && a.slotIndex === colIdx
              );

              return (
                <div
                  key={colIdx}
                  data-lane-column={laneMeta.number}
                  data-lane-index={laneMeta.index}
                  data-lane-position={laneMeta.position}
                  className={`flex flex-col items-center justify-between gap-1.5 rounded-xl p-1 transition ${
                    isContestedColumn
                      ? 'bg-amber-300/25 ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                      : ''
                  }`}
                >
                  {/* Persistent Authoritative Rival Lane Header (Mirrored in NPC battles: Left=Rival Lane 3, Middle=Rival Lane 2, Right=Rival Lane 1) */}
                  <div
                    data-lane-header="rival"
                    data-lane-index={oppColIdx}
                    data-lane-number={oppLaneMeta.number}
                    data-lane-position={laneMeta.position}
                    className="mlp-playmat-label text-center font-mono-num text-[9px] font-extrabold leading-none tracking-wider text-fuchsia-100/95 uppercase"
                  >
                    {oppLaneMeta.rivalLabel}
                  </div>

                  {/* Rival Adventure Slot Frame (Exact 5:7 Trading Card Proportion + Filigree Print) */}
                  <div
                    ref={(el) => {
                      oppSlotElRefs.current[oppColIdx] = el;
                    }}
                    data-lane-side="rival"
                    data-lane-index={oppColIdx}
                    data-lane-number={oppLaneMeta.number}
                    data-lane-position={laneMeta.position}
                    aria-label={oppLaneMeta.rivalLabel}
                    onDragOver={(e) => {
                      if (oppEventTargetAction) {
                        e.preventDefault();
                        setHoverDropTarget(`opp-${oppColIdx}`);
                      }
                    }}
                    onDragLeave={() => {
                      if (hoverDropTarget === `opp-${oppColIdx}`) setHoverDropTarget(null);
                    }}
                    onDrop={(e) => {
                      if (oppEventTargetAction) {
                        e.preventDefault();
                        e.stopPropagation();
                        dispatchAction(oppEventTargetAction);
                      }
                    }}
                    className={`relative w-[var(--mat-adv-card-w)] space-y-1 rounded-xl p-0.5 transition ${
                      flashedSlots.has(`opp-${oppColIdx}`) ? 'animate-effect-flash' : ''
                    } ${
                      isHoveringOppSlot && oppEventTargetAction ? 'scale-[1.03]' : ''
                    } ${oppChar ? '' : 'playmat-printed-slot-rival'}`}
                  >
                    {oppChar && oppCard ? (
                      <>
                        <KayouCardView
                          card={oppCard}
                          customImages={customImages}
                          compact
                          tapped={oppChar.tapped}
                          isNewlyEntered={newlyEnteredUids.has(oppChar.uid)}
                          clashAnim={slotClashAnims[`opp-${oppColIdx}`] ?? null}
                          highlightValid={Boolean(oppEventTargetAction || oppDecisionOpt)}
                          effectiveInspiration={oppInsp ?? 0}
                          treats={oppChar.treats}
                          presents={oppChar.presents}
                          adornedCount={oppChar.adornedItems.length}
                          showPlaceholderLabel={false}
                          onClick={() => {
                            if (oppDecisionOpt) {
                              selectBoardDecisionOption(oppDecisionOpt.id);
                            } else if (oppEventTargetAction) {
                              dispatchAction(oppEventTargetAction);
                            } else {
                              onInspectCard(oppCard);
                            }
                          }}
                          onInspect={() => onInspectCard(oppCard)}
                        />
                        {oppDecisionOpt && (
                          <button
                            type="button"
                            onClick={() => selectBoardDecisionOption(oppDecisionOpt.id)}
                            className="min-h-[32px] w-full whitespace-nowrap rounded-lg bg-amber-400 px-2 text-[10px] font-extrabold text-slate-950 shadow-md hover:bg-amber-300"
                          >
                            Select {oppLaneMeta.rivalLabel}
                          </button>
                        )}
                        {!oppDecisionOpt && oppEventTargetAction && (
                          <button
                            type="button"
                            onClick={() => dispatchAction(oppEventTargetAction)}
                            className="min-h-[32px] w-full whitespace-nowrap rounded-lg bg-rose-500 px-2 text-[10px] font-bold text-white hover:bg-rose-400"
                          >
                            Target {oppLaneMeta.rivalLabel}
                          </button>
                        )}
                        {oppChar.adornedItems.length > 0 && (
                          <div className="relative space-y-1 pl-2 pt-0.5">
                            <div className="pointer-events-none absolute bottom-2 left-1 top-0 w-px bg-sky-400/50" />
                            {oppChar.adornedItems.map((it) => {
                              const ic = cardDB.getCardById(it.cardId);
                              if (!ic) return null;
                              const oppItemDecisionOpt =
                                activeBoardDecision?.kind === 'CHOOSE_ITEM_TARGET'
                                  ? activeBoardDecision.options.find(
                                      (o) =>
                                        o.ownerIndex === oppSeatIndex &&
                                        o.slotIndex === oppColIdx &&
                                        o.itemUid === it.uid
                                    )
                                  : undefined;
                              return (
                                <button
                                  key={it.uid}
                                  type="button"
                                  onClick={() => {
                                    if (oppItemDecisionOpt) {
                                      selectBoardDecisionOption(oppItemDecisionOpt.id);
                                    } else {
                                      onInspectCard(ic);
                                    }
                                  }}
                                  className={`flex min-h-[26px] w-full items-center justify-between gap-1 rounded border px-2 text-[10px] transition ${
                                    oppItemDecisionOpt
                                      ? 'border-amber-300 bg-amber-500/25 font-bold text-white ring-2 ring-amber-400/80 hover:bg-amber-500/35'
                                      : 'border-sky-400/40 bg-sky-950/65 text-sky-200 hover:bg-sky-900/70'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-1 font-medium">
                                    <Link2 className="h-2.5 w-2.5 shrink-0 text-sky-300" />
                                    <span className="truncate">{ic.name}</span>
                                  </span>
                                  <span className={oppItemDecisionOpt ? 'rounded bg-amber-400 px-1 text-[9px] font-extrabold text-slate-950 uppercase' : 'text-[9px] text-sky-300'}>
                                    {oppItemDecisionOpt ? 'Select' : 'Inspect'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="relative flex aspect-[5/7] w-full flex-col items-center justify-center rounded-lg text-center text-[9.5px]">
                        <PlaymatSlotFiligree isOpponent />
                        <span className="mlp-playmat-label font-bold tracking-wide uppercase opacity-90">
                          {oppLaneMeta.rivalLabel}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Center Clash Line Divider */}
                  <div className={`w-full max-w-[138px] ${activeFocusZone === 'clash' ? 'rounded-lg ring-2 ring-amber-300 shadow-md shadow-amber-400/30' : ''}`}>
                    <LaneClashBadge
                      colIdx={colIdx}
                      oppInsp={oppInsp}
                      myInsp={myInsp}
                      isContested={isContestedColumn}
                      isResolved={isResolvedColumn}
                    />
                  </div>

                  {/* Player Adventure Slot Frame (Exact 5:7 Trading Card Proportion + Drag-Drop & Filigree Print) */}
                  <div
                    ref={(el) => {
                      mySlotElRefs.current[colIdx] = el;
                    }}
                    data-lane-side="player"
                    data-lane-index={laneMeta.index}
                    data-lane-number={laneMeta.number}
                    data-lane-position={laneMeta.position}
                    aria-label={laneMeta.playerLabel}
                    onDragOver={(e) => {
                      if (canDropCharHere || canAdornItemHere || myEventTargetAction) {
                        e.preventDefault();
                        setHoverDropTarget(colIdx);
                      } else if (draggedHandIdx !== null && activeHandCard?.subtype === 'event' && !myChar) {
                        // Intercept drop on empty Character Lane so we can explicitly reject it with rules feedback
                        e.preventDefault();
                      }
                    }}
                    onDragLeave={() => {
                      if (hoverDropTarget === colIdx) setHoverDropTarget(null);
                    }}
                    onDrop={(e) => {
                      if (activeHandIdx === null || !activeHandCard) return;
                      if (canDropCharHere) {
                        e.preventDefault();
                        e.stopPropagation();
                        dispatchAction({
                          type: 'PLAY_CHARACTER',
                          playerIndex: mySeatIndex,
                          cardId: activeHandCard.id,
                          handIndex: activeHandIdx,
                          slotIndex: colIdx,
                        });
                      } else if (canAdornItemHere) {
                        e.preventDefault();
                        e.stopPropagation();
                        dispatchAction({
                          type: 'PLAY_ITEM',
                          playerIndex: mySeatIndex,
                          cardId: activeHandCard.id,
                          handIndex: activeHandIdx,
                          targetSlot: colIdx,
                        });
                      } else if (myEventTargetAction) {
                        e.preventDefault();
                        e.stopPropagation();
                        dispatchAction(myEventTargetAction);
                      } else if (activeHandCard.subtype === 'event' && !myChar) {
                        e.preventDefault();
                        e.stopPropagation();
                        setDraggedHandIdx(null);
                        setHoverDropTarget(null);
                        setIllegalNotice(
                          'Event cards cannot occupy Character Lanes — cast Events in the Event Cast Zone below (or target a highlighted Character) to resolve their effect and send them to the Retirement Area.'
                        );
                      }
                    }}
                    className={`relative w-[var(--mat-adv-card-w)] space-y-1 rounded-xl p-0.5 transition ${
                      flashedSlots.has(`me-${colIdx}`) ? 'animate-effect-flash' : ''
                    } ${
                      isHoveringSlot && (canDropCharHere || canAdornItemHere || myEventTargetAction) ? 'scale-[1.03]' : ''
                    }`}
                  >
                    {myChar && myCard ? (
                      <>
                        <KayouCardView
                          card={myCard}
                          customImages={customImages}
                          compact
                          tapped={myChar.tapped}
                          isNewlyEntered={newlyEnteredUids.has(myChar.uid)}
                          clashAnim={slotClashAnims[`me-${colIdx}`] ?? null}
                          highlightValid={canAdornItemHere || Boolean(myEventTargetAction) || Boolean(myDecisionOpt)}
                          effectiveInspiration={myInsp ?? 0}
                          treats={myChar.treats}
                          presents={myChar.presents}
                          adornedCount={myChar.adornedItems.length}
                          showPlaceholderLabel={false}
                          onClick={() => {
                            if (myDecisionOpt) {
                              selectBoardDecisionOption(myDecisionOpt.id);
                            } else if (canAdornItemHere && activeHandIdx !== null && activeHandCard) {
                              dispatchAction({
                                type: 'PLAY_ITEM',
                                playerIndex: mySeatIndex,
                                cardId: activeHandCard.id,
                                handIndex: activeHandIdx,
                                targetSlot: colIdx,
                              });
                            } else if (myEventTargetAction) {
                              dispatchAction(myEventTargetAction);
                            } else if (
                              activeHandCard?.subtype === 'item' &&
                              isMyTurnToAct &&
                              gameState.phase === 'MAIN'
                            ) {
                              const reason = isTutorialMatch
                                ? explainTutorialIllegalAttempt(gameState, activeHandCard.id, colIdx)
                                : getCardPlayabilityReason(activeHandCard, gameState, mySeatIndex);
                              setIllegalNotice(
                                reason ?? `${activeHandCard.name} cannot adorn ${myCard.name}.`
                              );
                            } else {
                              onInspectCard(myCard);
                            }
                          }}
                          onInspect={() => onInspectCard(myCard)}
                        />

                        {myDecisionOpt && (
                          <button
                            type="button"
                            onClick={() => selectBoardDecisionOption(myDecisionOpt.id)}
                            className="min-h-[32px] w-full whitespace-nowrap rounded-lg bg-amber-400 px-2 text-[10px] font-extrabold text-slate-950 shadow-md hover:bg-amber-300"
                          >
                            Select {laneMeta.playerLabel}
                          </button>
                        )}

                        {!myDecisionOpt && (canAdornItemHere || myEventTargetAction) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (canAdornItemHere && activeHandIdx !== null && activeHandCard) {
                                dispatchAction({
                                  type: 'PLAY_ITEM',
                                  playerIndex: mySeatIndex,
                                  cardId: activeHandCard.id,
                                  handIndex: activeHandIdx,
                                  targetSlot: colIdx,
                                });
                              } else if (myEventTargetAction) {
                                dispatchAction(myEventTargetAction);
                              }
                            }}
                            className="min-h-[32px] w-full whitespace-nowrap rounded-lg bg-emerald-500 px-2 text-[10px] font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            {canAdornItemHere ? 'Attach Item Here' : 'Cast Event → Retirement'}
                          </button>
                        )}

                        {myChar.adornedItems.length > 0 && (
                          <div className="relative space-y-1 pl-2 pt-0.5">
                            <div className="pointer-events-none absolute bottom-2 left-1 top-0 w-px bg-sky-400/60" />
                            {myChar.adornedItems.map((it) => {
                              const ic = cardDB.getCardById(it.cardId);
                              if (!ic) return null;
                              const myItemDecisionOpt =
                                activeBoardDecision?.kind === 'CHOOSE_ITEM_TARGET'
                                  ? activeBoardDecision.options.find(
                                      (o) =>
                                        o.ownerIndex === mySeatIndex &&
                                        o.slotIndex === colIdx &&
                                        o.itemUid === it.uid
                                    )
                                  : undefined;
                              const useItemAct = !myItemDecisionOpt
                                ? legalActions.find(
                                    (a) => a.type === 'ACTIVATE_ITEM' && a.slotIndex === colIdx && a.itemUid === it.uid
                                  )
                                : undefined;
                              return (
                                <div
                                  key={it.uid}
                                  className={`flex items-center justify-between gap-1 rounded border px-1.5 py-1 text-[10px] shadow-sm transition ${
                                    myItemDecisionOpt
                                      ? 'border-amber-300 bg-amber-500/25 ring-2 ring-amber-400/80'
                                      : 'border-sky-400/50 bg-sky-950/70'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (myItemDecisionOpt) {
                                        selectBoardDecisionOption(myItemDecisionOpt.id);
                                      } else {
                                        onInspectCard(ic);
                                      }
                                    }}
                                    className="flex min-w-0 flex-1 items-center gap-1 truncate text-left font-medium text-sky-100 hover:text-white"
                                    title={`${ic.name}: ${ic.rawEffectText}`}
                                  >
                                    <Link2 className="h-2.5 w-2.5 shrink-0 text-sky-300" />
                                    <span className="truncate">{ic.name}</span>
                                  </button>
                                  {myItemDecisionOpt && (
                                    <button
                                      type="button"
                                      onClick={() => selectBoardDecisionOption(myItemDecisionOpt.id)}
                                      className="min-h-[26px] shrink-0 whitespace-nowrap rounded bg-amber-400 px-2 text-[10px] font-extrabold text-slate-950 hover:bg-amber-300"
                                    >
                                      Select
                                    </button>
                                  )}
                                  {useItemAct && (
                                    <button
                                      type="button"
                                      onClick={() => dispatchAction(useItemAct)}
                                      className="min-h-[26px] shrink-0 whitespace-nowrap rounded bg-emerald-500 px-2 text-[10px] font-bold text-slate-950 hover:bg-emerald-400"
                                    >
                                      Use
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {(() => {
                          const charAbilityStatus = getCharacterAbilityStatus(gameState, mySeatIndex, colIdx);
                          const hasOwnReadyActivate = activateActions.some((a) => !a.grantedAbilityId);
                          const showUnavailableOwnAbility =
                            !hasOwnReadyActivate &&
                            charAbilityStatus.hasActivatedAbility &&
                            isMyTurnToAct &&
                            gameState.phase === 'MAIN' &&
                            !gameState.pendingDecision;

                          if (activateActions.length === 0 && !showUnavailableOwnAbility) return null;

                          return (
                            <div className="flex flex-wrap gap-1">
                              {activateActions.map((act, aIdx) => {
                                const ga = act.grantedAbilityId
                                  ? myChar.grantedActivatedAbilities?.find((g) => g.id === act.grantedAbilityId)
                                  : undefined;
                                const btnLabel = ga
                                  ? ga.sourceName
                                  : charAbilityStatus.costLabel && charAbilityStatus.costLabel !== 'Activate'
                                    ? `Activate · ${charAbilityStatus.costLabel}`
                                    : 'Activate Ability';
                                const btnTitle = ga
                                  ? `${ga.sourceName}: ${ga.effectText}`
                                  : `${charAbilityStatus.costLabel}: ${charAbilityStatus.effectText}`;
                                return (
                                  <button
                                    key={act.grantedAbilityId ?? `own-${aIdx}`}
                                    type="button"
                                    title={btnTitle}
                                    onClick={() => dispatchAction(act)}
                                    className="min-h-[34px] flex-1 whitespace-nowrap rounded-lg bg-purple-500 px-2 text-[10px] font-bold text-white shadow-sm hover:bg-purple-400"
                                  >
                                    {btnLabel}
                                  </button>
                                );
                              })}
                              {showUnavailableOwnAbility && (
                                <button
                                  type="button"
                                  title={charAbilityStatus.blockedReason ?? charAbilityStatus.effectText}
                                  onClick={() => {
                                    setIllegalNotice(
                                      `${myCard.name}: ${charAbilityStatus.blockedReason ?? 'Ability cannot be activated right now.'}`
                                    );
                                  }}
                                  className="min-h-[30px] flex-1 whitespace-nowrap rounded-lg border border-white/15 bg-slate-900/75 px-2 text-[10px] font-semibold text-slate-400 hover:border-amber-300/40 hover:text-amber-200"
                                >
                                  {charAbilityStatus.costLabel && charAbilityStatus.costLabel !== 'Activate'
                                    ? `Ability (${charAbilityStatus.costLabel})`
                                    : 'Ability Unavailable'}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={!canDropCharHere && !myEmptySlotDecisionOpt && activeHandCard?.subtype !== 'event'}
                        onClick={() => {
                          if (myEmptySlotDecisionOpt) {
                            selectBoardDecisionOption(myEmptySlotDecisionOpt.id);
                          } else if (canDropCharHere && activeHandIdx !== null && activeHandCard) {
                            dispatchAction({
                              type: 'PLAY_CHARACTER',
                              playerIndex: mySeatIndex,
                              cardId: activeHandCard.id,
                              handIndex: activeHandIdx,
                              slotIndex: colIdx,
                            });
                          } else if (activeHandCard?.subtype === 'event') {
                            setIllegalNotice(
                              'Event cards cannot occupy Character Lanes — cast Events in the Event Cast Zone below (or click a highlighted Character target) to resolve their effect and send them to the Retirement Area.'
                            );
                          }
                        }}
                        className={`relative flex aspect-[5/7] w-full flex-col items-center justify-center rounded-xl text-[10px] transition ${
                          myEmptySlotDecisionOpt
                            ? 'cursor-pointer border-2 border-amber-300 bg-amber-300/35 font-extrabold text-[#2b1038] ring-2 ring-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.5)] hover:bg-amber-300/45'
                            : canDropCharHere && tutorialGuidance?.recommendedSlotIndex === colIdx
                              ? 'border-2 border-amber-300 bg-amber-300/35 font-extrabold text-[#2b1038] ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)] hover:bg-amber-300/45'
                              : canDropCharHere
                                ? isHoveringSlot
                                  ? 'border-2 border-emerald-300 bg-emerald-400/40 font-extrabold text-white ring-2 ring-emerald-200'
                                  : 'border-2 border-emerald-300 bg-emerald-400/25 font-bold text-white ring-2 ring-emerald-300/80 hover:bg-emerald-400/35'
                                : 'playmat-printed-slot text-white/95'
                        }`}
                      >
                        <PlaymatSlotFiligree />
                        <span className="mlp-playmat-label text-[9.5px] font-extrabold tracking-wide uppercase">
                          {laneMeta.playerLabel}
                        </span>
                        {myEmptySlotDecisionOpt ? (
                          <span className="mt-1 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                            {myEmptySlotDecisionOpt.label}
                          </span>
                        ) : canDropCharHere && tutorialGuidance?.recommendedSlotIndex === colIdx ? (
                          <span className="mt-1 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                            Place Here
                          </span>
                        ) : canDropCharHere ? (
                          <span className="mt-1 rounded bg-emerald-500/90 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-950">
                            {isHoveringSlot ? 'Drop' : 'Play Here'}
                          </span>
                        ) : null}
                      </button>
                    )}
                  </div>

                  {/* Persistent Authoritative Player Lane Footer (Left=Lane 1, Middle=Lane 2, Right=Lane 3) */}
                  <div
                    data-lane-header="player"
                    data-lane-index={laneMeta.index}
                    data-lane-number={laneMeta.number}
                    data-lane-position={laneMeta.position}
                    className="mlp-playmat-label text-center font-mono-num text-[9px] font-extrabold leading-none tracking-wider text-white/95 uppercase"
                  >
                    {laneMeta.playerLabel}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* PLAYER MIDDLE ROW (Exact Physical Playmat Layout: Main Character | Story Area [4 Stages + Plans] | Retirement Area — Always Horizontal) */}
        <section
          aria-label="Your Middle Row"
          className="grid grid-cols-[58px_minmax(0,1fr)_58px] items-stretch gap-1.5 sm:grid-cols-[78px_minmax(0,1fr)_78px] sm:gap-2.5 lg:grid-cols-[96px_minmax(0,1fr)_96px]"
        >
          <div>
            <MainCharacterMatSlot
              card={myMcCard}
              customImages={customImages}
              sideLabel="Your MC"
              isActiveTurn={actingSeat === mySeatIndex}
              onInspect={onInspectCard}
            />
          </div>

          <div
            onClick={isStep1TourActive ? () => handleSelectTourZone('player_story') : undefined}
            className={`relative min-w-0 ${
              isStep1TourActive
                ? touredZones.includes('player_story')
                  ? 'cursor-pointer rounded-xl ring-2 ring-emerald-400/90'
                  : 'cursor-pointer rounded-xl ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                : activeFocusZone === 'story'
                  ? 'rounded-xl ring-2 ring-amber-300 shadow-lg shadow-amber-400/30'
                  : ''
            }`}
          >
            {isStep1TourActive && !touredZones.includes('player_story') && (
              <div className="pointer-events-none absolute -top-2.5 left-2 z-20 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                Click: Your Story &amp; Plans
              </div>
            )}
            <StoryPlansMatZone
              storyDeckIds={me.storyDeckIds}
              storyStage={me.storyStage}
              plans={me.plans}
              sleeveId={mySleeveId}
              customImages={customImages}
              zoneRef={myStoryZoneElRef}
              pulseEffect={storyPulseOwner === 'me'}
              planDecisionOptions={myPlanDecisionOptions}
              onSelectDecisionOption={selectBoardDecisionOption}
              onInspect={(card) => {
                if (isStep1TourActive) handleSelectTourZone('player_story');
                else onInspectCard(card);
              }}
            />
          </div>

          <div>
            <RetirementPileSlot
              retirementIds={me.retirementArea}
              customImages={customImages}
              retirementRef={myRetirementElRef}
              onInspectCard={onInspectCard}
              onOpenRetirementPile={() => setRetirementModalOwner('me')}
            />
          </div>
        </section>

        {/* PLAYER BACK ROW (Exact Physical Playmat Layout: Scene Deck Area | Scene Area | Main Deck Area — Always Horizontal) */}
        <section
          aria-label="Your Back Row"
          className="grid grid-cols-[58px_minmax(0,1fr)_58px] items-stretch gap-1.5 sm:grid-cols-[78px_minmax(0,1fr)_78px] sm:gap-2.5 lg:grid-cols-[96px_minmax(0,1fr)_96px]"
        >
          <div>
            <SceneDeckPileSlot
              sceneDeckCount={me.sceneDeck.length}
              sleeveId={mySleeveId}
              onOpenDeckZoneInfo={(zone) => setDeckZoneInfoModal({ owner: 'me', zone })}
            />
          </div>

          <div
            onClick={isStep1TourActive ? () => handleSelectTourZone('harmony_scenes') : undefined}
            className={`relative min-w-0 ${
              isStep1TourActive
                ? touredZones.includes('harmony_scenes')
                  ? 'cursor-pointer rounded-xl ring-2 ring-emerald-400/90'
                  : 'cursor-pointer rounded-xl ring-2 ring-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                : activeFocusZone === 'scenes' || tutorialGuidance?.recommendedButton === 'inspo_boost'
                  ? 'rounded-xl ring-2 ring-amber-300 shadow-lg shadow-amber-400/30'
                  : ''
            }`}
          >
            {isStep1TourActive && !touredZones.includes('harmony_scenes') && (
              <div className="pointer-events-none absolute -top-2.5 left-2 z-20 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                Click: Harmony Scenes
              </div>
            )}
            <SceneMatRow
              scenes={me.sceneArea}
              isPlayer
              sleeveId={mySleeveId}
              customImages={customImages}
              legalActions={legalActions}
              sceneDecisionOptions={mySceneDecisionOptions}
              sceneRowRef={mySceneRowElRef}
              onSelectDecisionOption={selectBoardDecisionOption}
              onDispatchAction={dispatchAction}
              onInspectCard={(card) => {
                if (isStep1TourActive) handleSelectTourZone('harmony_scenes');
                else onInspectCard(card);
              }}
            />
          </div>

          <div>
            <MainDeckPileSlot
              mainDeckCount={me.mainDeck.length}
              sleeveId={mySleeveId}
              deckRef={myDeckElRef}
              onOpenDeckZoneInfo={(zone) => setDeckZoneInfoModal({ owner: 'me', zone })}
            />
          </div>
        </section>

        {/* PHYSICAL PLAYMAT BOTTOM PHASE CHEVRON TRACK + INTEGRATED TURN ACTION CONTROLS */}
        <section
          aria-label="Turn Phase Controls"
          className="rounded-xl border border-white/60 bg-[#3a1950]/82 px-2 py-1.5 shadow-md backdrop-blur-sm sm:px-3"
        >
          <div className="flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-3">
            {/* Left: Turn Meta + Authentic 4-Step Interlocking Playmat Phase Chevrons */}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2.5">
              <div className="flex shrink-0 flex-wrap items-center gap-x-2 text-[11px]">
                <span className="font-mono-num font-extrabold tabular-nums text-amber-300">
                  Turn {gameState.turnNumber}
                </span>
                <span className="text-fuchsia-300/50" aria-hidden="true">·</span>
                <span className={isMyTurnToAct ? 'font-bold text-emerald-300' : 'font-semibold text-fuchsia-100'}>
                  {isMyTurnToAct
                    ? 'Your Turn'
                    : gameState.phase === 'CONTACT' && gameState.contact?.awaitingInspoBoostDecision
                      ? `${gameState.players[actingSeat].name}: Inspo Boost...`
                      : gameState.phase === 'CONTACT' && gameState.contact?.awaitingUnopposedChoice
                        ? `${gameState.players[actingSeat].name}: Choosing...`
                        : `${gameState.players[actingSeat].name}'s Turn`}
                </span>
                {me.sceneArea.length > 0 && (
                  <>
                    <span className="hidden text-fuchsia-300/50 sm:inline" aria-hidden="true">·</span>
                    <span
                      className="hidden font-mono-num text-[10.5px] font-bold tabular-nums text-amber-200 sm:inline"
                      title={`${myHarmonyAvailable} of ${me.sceneArea.length} Harmony Ready`}
                    >
                      Harmony {myHarmonyAvailable}/{me.sceneArea.length}
                    </span>
                  </>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <PlaymatPhaseChevronTrack currentPhase={gameState.phase} />
              </div>
            </div>

            {/* Right: Undo & Primary Action Controls */}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              {!isOnlinePvp && (
                <button
                  type="button"
                  disabled={undoStack.length === 0 || gameState.phase === 'GAME_OVER'}
                  onClick={handleUndoMove}
                  title={
                    undoStack.length > 0
                      ? `Undo: ${undoStack[undoStack.length - 1].label} (${undoStack.length} of 3 available)`
                      : 'No moves to undo (up to 3 player moves in AI matches)'
                  }
                  className="flex min-h-[38px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-white/25 bg-white/10 px-2.5 text-[11px] font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5 text-amber-300" />
                  <span className="font-mono-num">Undo ({undoStack.length}/3)</span>
                </button>
              )}

              {selectedEventAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(selectedEventAction)}
                  className="min-h-[38px] whitespace-nowrap shrink-0 rounded-lg bg-sky-400 px-3 text-[11px] font-extrabold text-slate-950 shadow hover:bg-sky-300"
                >
                  Cast Event ({selectedHandCard?.name})
                </button>
              )}

              {advanceAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(advanceAction)}
                  className={`flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-amber-300 px-3.5 text-[11px] font-extrabold text-[#2a0f38] shadow hover:bg-amber-200 ${
                    tutorialGuidance?.recommendedButton === 'end_turn' ||
                    tutorialGuidance?.recommendedButton === 'enter_contact'
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#3a1950] shadow-[0_0_20px_rgba(251,191,36,0.6)]'
                      : ''
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-[#2a0f38]" />
                  <span>
                    {gameState.turnNumber <= 2
                      ? `End Turn ${gameState.turnNumber}`
                      : 'Enter Contact'}
                  </span>
                </button>
              )}

              {resolveColAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(resolveColAction)}
                  className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg bg-amber-300 px-3.5 text-[11px] font-extrabold text-[#2a0f38] shadow hover:bg-amber-200 ${
                    tutorialGuidance?.recommendedButton === 'resolve_lane'
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#3a1950] shadow-[0_0_20px_rgba(251,191,36,0.6)]'
                      : ''
                  }`}
                >
                  Resolve Lane {(gameState.contact?.currentColumn ?? 0) + 1}
                </button>
              )}

              {passBoostAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(passBoostAction)}
                  className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border border-amber-300 bg-amber-400/20 px-3 text-[11px] font-bold text-amber-100 hover:bg-amber-400/30 ${
                    tutorialGuidance?.recommendedButton === 'pass_boost'
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#3a1950]'
                      : ''
                  }`}
                >
                  Pass Boost
                </button>
              )}

              {interveneAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(interveneAction)}
                  className="flex min-h-[38px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-rose-500 px-3 text-[11px] font-bold text-white shadow hover:bg-rose-400"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Intervene Plan</span>
                </button>
              )}

              {promoteAction && (
                <button
                  type="button"
                  onClick={() => dispatchAction(promoteAction)}
                  className={`flex min-h-[38px] items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-emerald-400 px-3.5 text-[11px] font-extrabold text-slate-950 shadow hover:bg-emerald-300 ${
                    tutorialGuidance?.recommendedButton === 'promote'
                      ? 'ring-2 ring-white ring-offset-2 ring-offset-[#3a1950] shadow-[0_0_20px_rgba(52,211,153,0.6)]'
                      : ''
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Promote ({STAGE_LABELS[me.storyStage + 1]})</span>
                </button>
              )}
            </div>
          </div>

          {tutorialHint && (
            <div className="mt-1 flex items-center gap-1.5 border-t border-white/15 pt-1 text-[10.5px] text-fuchsia-100/95">
              <HelpCircle className="h-3 w-3 shrink-0 text-amber-300" />
              <span className="truncate">{tutorialHint}</span>
            </div>
          )}
        </section>

        {/* DEDICATED EVENT CAST ZONE (Shown when selecting or dragging an untargeted playable Event — separate from Character Lanes) */}
        {activeHandCard?.subtype === 'event' && selectedEventAction && (
          <section
            aria-label="Event Cast Zone"
            onDragOver={(e) => {
              e.preventDefault();
              setHoverDropTarget('event');
            }}
            onDragLeave={() => {
              if (hoverDropTarget === 'event') setHoverDropTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dispatchAction(selectedEventAction);
            }}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-2.5 transition ${
              hoverDropTarget === 'event'
                ? 'border-sky-300 bg-sky-500/25 ring-2 ring-sky-300/80 shadow-lg shadow-sky-500/20'
                : 'border-sky-400/70 bg-sky-950/60 hover:bg-sky-900/55'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-extrabold tracking-wide text-sky-200 uppercase">
                  Event Cast Zone
                </span>
                <span className="text-sky-400/70" aria-hidden="true">·</span>
                <span className="font-bold text-white">{activeHandCard.name}</span>
                <span className="font-mono-num text-[11px] text-amber-300">
                  Cost {getEffectiveHarmonyCost(activeHandCard, gameState, mySeatIndex)}
                </span>
                <span className="text-[11px] text-sky-200/90">
                  Resolves effect → Moves to Retirement Area
                </span>
              </div>
              {activeHandCard.rawEffectText && (
                <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-200/90">
                  {activeHandCard.rawEffectText}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dispatchAction(selectedEventAction)}
              className="min-h-[38px] shrink-0 whitespace-nowrap rounded-lg bg-sky-400 px-4 text-xs font-extrabold text-slate-950 shadow hover:bg-sky-300"
            >
              {hoverDropTarget === 'event' ? 'Release to Cast Event' : 'Cast Event → Retirement'}
            </button>
          </section>
        )}

        {/* PLAYER HAND TRAY (Grounded Royal Plum Edge + Responsive 5:7 Card Fan) */}
        <section
          aria-label="Your Hand"
          className={`rounded-xl border bg-[#2b123d]/82 px-2 py-1.5 sm:px-3 sm:py-2 space-y-1.5 backdrop-blur-sm transition ${
            activeFocusZone === 'hand_lanes'
              ? 'border-amber-300 ring-2 ring-amber-300 shadow-lg shadow-amber-400/25'
              : 'border-white/45'
          }`}
        >
          {/* Selected Card Preview & Quick Play Strip */}
          {selectedHandCard ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-[#230e33]/95 px-2.5 py-1.5 text-xs">
              <button
                type="button"
                onClick={() => onInspectCard(selectedHandCard)}
                title={`Zoom ${selectedHandCard.name}`}
                className="shrink-0"
              >
                <CardThumbnail card={selectedHandCard} customImages={customImages} size="sm" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-white">{selectedHandCard.name}</span>
                  <span className="font-mono-num text-[11px] text-amber-300">
                    Cost {selectedEffCost}
                    {selectedHandCard.subtype === 'character' ? ` · Inspo ${selectedHandCard.inspiration}` : ''}
                  </span>
                  <span className="text-[11px] text-sky-200">
                    {selectedEventAction
                      ? 'Event · Cast in Event Cast Zone → resolves effect & moves to Retirement Area'
                      : targetedEventActionsForSelected.length > 0
                        ? 'Event · Choose a highlighted Character target → resolves effect & moves to Retirement Area'
                        : legalSlotsForSelectedChar.size > 0
                          ? 'Character · Tap or drag to a glowing Character Lane'
                          : legalItemActionsForSelected.length > 0
                            ? 'Item · Choose which Character to attach this Item to'
                            : selectedPlayabilityReason ?? 'Select an action or inspect card details'}
                  </span>
                </div>
                {selectedHandCard.rawEffectText && (
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-fuchsia-100/85">
                    {selectedHandCard.rawEffectText}
                  </p>
                )}
                {(legalItemActionsForSelected.length > 0 || targetedEventActionsForSelected.length > 0) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {legalItemActionsForSelected.map((itemAct) => {
                      const targetCh = me.adventureSlots[itemAct.targetSlot];
                      const targetCard = targetCh ? cardDB.getCardById(targetCh.cardId) : null;
                      return (
                        <button
                          key={`pick-item-${itemAct.targetSlot}`}
                          type="button"
                          onClick={() => dispatchAction(itemAct)}
                          className="min-h-[34px] whitespace-nowrap rounded-lg bg-emerald-400 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
                        >
                          Attach to {getLaneLabel(itemAct.targetSlot)}: {targetCard?.name ?? 'Character'}
                        </button>
                      );
                    })}
                    {[...targetedEventActionsForSelected]
                      .sort((a, b) => {
                        const ownerA = a.targetOwner ?? mySeatIndex;
                        const ownerB = b.targetOwner ?? mySeatIndex;
                        if (ownerA !== ownerB) return ownerA === oppSeatIndex ? -1 : 1;
                        const slotA = a.targetSlot ?? 0;
                        const slotB = b.targetSlot ?? 0;
                        if (ownerA === oppSeatIndex) {
                          const oppOrder = getOpponentLaneDisplayOrder(gameState);
                          return oppOrder.indexOf(slotA as 0 | 1 | 2) - oppOrder.indexOf(slotB as 0 | 1 | 2);
                        }
                        return slotA - slotB;
                      })
                      .map((evAct) => {
                      const ownerIdx = evAct.targetOwner ?? mySeatIndex;
                      const slotIdx = evAct.targetSlot!;
                      const targetCh = gameState.players[ownerIdx].adventureSlots[slotIdx];
                      const targetCard = targetCh ? cardDB.getCardById(targetCh.cardId) : null;
                      const isRivalTarget = ownerIdx === oppSeatIndex;
                      return (
                        <button
                          key={`pick-ev-${ownerIdx}-${slotIdx}`}
                          type="button"
                          onClick={() => dispatchAction(evAct)}
                          className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 text-[11px] font-bold ${
                            isRivalTarget
                              ? 'bg-rose-500 text-white hover:bg-rose-400'
                              : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                          }`}
                        >
                          {getLaneLabel(slotIdx, isRivalTarget)}: {targetCard?.name ?? 'Character'}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {selectedEventAction && (
                  <button
                    type="button"
                    onClick={() => dispatchAction(selectedEventAction)}
                    className="min-h-[34px] whitespace-nowrap rounded-lg bg-sky-400 px-3 text-xs font-extrabold text-slate-950 hover:bg-sky-300"
                  >
                    Cast Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onInspectCard(selectedHandCard)}
                  className="min-h-[34px] whitespace-nowrap rounded-lg border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Zoom
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedHandIdx(null)}
                  className="min-h-[34px] whitespace-nowrap rounded-lg border border-white/20 px-2 text-xs text-fuchsia-100 hover:bg-white/10"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-[11px] text-fuchsia-100">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">
                  {isSpectator ? `${me.name}'s Hand (Hidden)` : 'Your Hand'}
                </span>
                <span className="font-mono-num font-bold tabular-nums text-amber-300">({me.hand.length})</span>
                <span className="hidden text-fuchsia-300/50 sm:inline" aria-hidden="true">·</span>
                <span className="hidden text-[10.5px] text-fuchsia-100/80 sm:inline">
                  {isSpectator
                    ? 'Private hand cards are hidden in Spectator Mode'
                    : isMyTurnToAct && gameState.phase === 'MAIN'
                      ? 'Drag or tap a highlighted card to play onto the mat'
                      : 'Tap any card to inspect details'}
                </span>
              </div>
            </div>
          )}

          <div
            ref={myHandTrayElRef}
            className="flex justify-start gap-1.5 overflow-x-auto pb-1 pt-3 sm:justify-center sm:gap-0 sm:-space-x-3 sm:px-2"
          >
            {me.hand.map((cid, idx) => {
              if (cid === '__HIDDEN__' || isSpectator) {
                return (
                  <div
                    key={`hidden-${idx}`}
                    className="relative w-[var(--mat-hand-card-w)] shrink-0 aspect-[63/88]"
                    title="Hidden card in player hand"
                  >
                    <CardBackMini sleeveId={mySleeveId} className="h-full w-full shadow-lg" />
                  </div>
                );
              }
              const card = cardDB.getCardById(cid);
              if (!card) return null;
              const effCost = getEffectiveHarmonyCost(card, gameState, mySeatIndex);
              const playable = legalActions.some(
                (a) =>
                  (a.type === 'PLAY_CHARACTER' || a.type === 'PLAY_EVENT' || a.type === 'PLAY_ITEM') &&
                  a.handIndex === idx
              );
              const selected = selectedHandIdx === idx;
              const isTutorialRecommendedCard =
                isTutorialMatch &&
                showTutorialCoach &&
                tutorialGuidance?.recommendedHandIndex === idx &&
                playable &&
                !selected;
              const shouldDim = isMyTurnToAct && gameState.phase === 'MAIN' && !playable;
              const isJustDrawn = justDrawnIndices.has(idx);

              return (
                <div
                  key={`${cid}-${idx}`}
                  className={`relative w-[var(--mat-hand-card-w)] shrink-0 transition-transform duration-150 ${
                    isJustDrawn ? 'animate-card-draw-land' : ''
                  } ${
                    selected
                      ? 'z-30 -translate-y-2'
                      : isTutorialRecommendedCard
                        ? 'z-20 -translate-y-2'
                        : 'hover:z-20 sm:hover:-translate-y-3'
                  }`}
                >
                  {isTutorialRecommendedCard && (
                    <div className="pointer-events-none absolute -top-5 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-slate-950 shadow-md">
                      Select to Play
                    </div>
                  )}
                  <KayouCardView
                    card={card}
                    customImages={customImages}
                    selected={selected}
                    highlightValid={playable || isTutorialRecommendedCard}
                    dimmed={shouldDim}
                    draggable={playable && isMyTurnToAct && gameState.phase === 'MAIN'}
                    onDragStart={(e) => {
                      if (!playable) return;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                      setDraggedHandIdx(idx);
                      setSelectedHandIdx(idx);
                    }}
                    onDragEnd={() => {
                      setDraggedHandIdx(null);
                      setHoverDropTarget(null);
                    }}
                    effectiveCost={effCost}
                    showPlaceholderLabel={false}
                    onClick={() => {
                      if (!isMyTurnToAct || gameState.phase !== 'MAIN') {
                        onInspectCard(card);
                        return;
                      }
                      if (!playable) {
                        const reason = isTutorialMatch
                          ? explainTutorialIllegalAttempt(gameState, card.id)
                          : getCardPlayabilityReason(card, gameState, mySeatIndex);
                        if (reason) setIllegalNotice(reason);
                      } else {
                        setIllegalNotice(null);
                      }
                      if (selected) {
                        if (selectedEventAction) {
                          dispatchAction(selectedEventAction);
                        } else {
                          onInspectCard(card);
                        }
                        return;
                      }
                      soundEngine.playCardSelect();
                      setSelectedHandIdx(idx);
                    }}
                    onInspect={() => onInspectCard(card)}
                  />
                </div>
              );
            })}
          </div>
        </section>
        </div>

        {isOnlinePvp &&
          matchChatOpen &&
          onCloseMatchChat &&
          onSendMatchChat &&
          onBlockChatUser &&
          onUnblockChatUser &&
          onReportChatMessage && (
            <div className="lg:shrink-0 lg:py-4 lg:pr-4">
              <MultiplayerChatBox
                variant="arena"
                channelType="match"
                roomCode={roomCode}
                title="Match Chat"
                subtitle={`Private duel with ${opp.name}`}
                currentUser={currentUser}
                myAvatar={save.avatar}
                messages={matchChatMessages}
                blockedUsers={blockedChatUsers}
                isOpen={matchChatOpen}
                chatError={chatError}
                opponentConnected={opponentConnected}
                chatConnected={chatConnected}
                onClose={onCloseMatchChat}
                onSendMessage={onSendMatchChat}
                onBlockUser={onBlockChatUser}
                onUnblockUser={onUnblockChatUser}
                onReportMessage={onReportChatMessage}
                onOpenAuth={onOpenAuth}
                onClearError={onClearChatError}
                onViewProfile={onViewProfile}
              />
            </div>
          )}
      </div>

      {/* Combat Log Drawer */}
      {showLog && (
        <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-white/15 bg-[#12102b] p-4 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <BookOpen className="h-4 w-4 text-amber-300" />
              <span>Battle Log</span>
            </div>
            <button
              type="button"
              onClick={() => setShowLog(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-3 flex-1 space-y-2 overflow-y-auto text-xs">
            {gameState.log
              .slice()
              .reverse()
              .map((entry) => (
                <div key={entry.id} className="rounded-lg border border-white/10 bg-slate-950/70 p-2">
                  <div className="font-mono-num text-[10px] text-amber-300">
                    T{entry.turn} · {entry.phase}
                  </div>
                  <div className="mt-0.5 text-slate-200">{entry.text}</div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#171436] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Match Paused</h2>
            <p className="mt-1 text-xs text-slate-300">
              {me.name} vs {opp.name} · Turn {gameState.turnNumber}
            </p>
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="min-h-[46px] w-full rounded-xl bg-amber-500 text-sm font-bold text-slate-950"
              >
                Resume Match
              </button>
              {isOnlinePvp && onReportConnectionIssue && (
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    onReportConnectionIssue();
                  }}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/10 text-sm font-semibold text-sky-200 hover:bg-sky-500/20"
                >
                  <Wifi className="h-4 w-4" />
                  <span>Report Connection Issue</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  dispatchAction({ type: 'CONCEDE', playerIndex: mySeatIndex });
                }}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 text-sm font-semibold text-rose-200"
              >
                <Flag className="h-4 w-4" />
                <span>Concede Match</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Tutorial Completion / Congratulations Modal */}
      {isTutorialMatch && gameState.phase === 'GAME_OVER' && gameState.winnerIndex !== null && (
        <TutorialCompletionModal
          won={gameState.winnerIndex === mySeatIndex}
          deckProfile={tutorialDeckProfile}
          turns={gameState.turnNumber}
          playerStoryStageLabel={STAGE_LABELS[me.storyStage]}
          rivalStoryStageLabel={STAGE_LABELS[opp.storyStage]}
          winReason={gameState.winReason || 'Tutorial match concluded.'}
          matchRewards={matchRewards}
          onEnterNormalGameplay={onExitArena}
          onStartNormalDuel={onStartNormalDuelAfterTutorial}
          onReplayTutorial={() => handleJumpToLesson(1)}
        />
      )}

      {/* Standard Victory / Defeat / Post-Match Summary Modal (Non-tutorial matches) */}
      {!isTutorialMatch && gameState.phase === 'GAME_OVER' && gameState.winnerIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div
            className={`animate-modal-pop relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border-2 p-6 text-center shadow-2xl ${
              !isSpectator && gameState.winnerIndex === mySeatIndex
                ? 'border-amber-300/75 bg-gradient-to-b from-[#23194d] via-[#171436] to-[#0d0d24] shadow-[0_24px_72px_rgba(251,191,36,0.28)]'
                : 'border-indigo-400/35 bg-gradient-to-b from-[#171530] via-[#121126] to-[#0a0b1a]'
            }`}
          >
            {!isSpectator && gameState.winnerIndex === mySeatIndex && (
              <VictoryCelebrationOverlay reducedMotion={save.settings.reducedMotion} />
            )}
            <Trophy
              className={`relative z-[1] mx-auto h-12 w-12 ${
                isSpectator || gameState.winnerIndex === mySeatIndex
                  ? 'text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.65)]'
                  : 'text-slate-400'
              }`}
            />
            <h2 className="relative z-[1] mt-3 font-display text-3xl font-bold text-white">
              {isSpectator
                ? `${gameState.players[gameState.winnerIndex].name} Wins!`
                : gameState.winnerIndex === mySeatIndex
                  ? 'Victory!'
                  : 'Defeat'}
            </h2>
            <p className="relative z-[1] mt-2 text-sm text-slate-200">{gameState.winReason}</p>
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-950/75 p-3 font-mono-num text-xs">
              <div>
                <div className="text-base font-bold text-white">{gameState.turnNumber}</div>
                <div className="text-slate-400">Turns</div>
              </div>
              <div>
                <div className="text-base font-bold text-emerald-300">{STAGE_LABELS[me.storyStage]}/IV</div>
                <div className="text-slate-400">{isSpectator ? me.name : 'Your Story'}</div>
              </div>
              <div>
                <div className="text-base font-bold text-rose-300">{STAGE_LABELS[opp.storyStage]}/IV</div>
                <div className="text-slate-400">{isSpectator ? opp.name : 'Rival Story'}</div>
              </div>
            </div>

            {/* Online Post-Match Competitive Summary (ELO, Duration, Tournament, MP Achievements) */}
            {!isSpectator && isOnlinePvp && matchResultSummary && (() => {
              const oppSeatIdx: 0 | 1 = mySeatIndex === 0 ? 1 : 0;
              const mySnap = matchResultSummary.players[mySeatIndex];
              const oppSnap = matchResultSummary.players[oppSeatIdx];
              const unlockedAchs = matchResultSummary.newlyUnlockedAchievements ?? [];
              return (
              <div className="mt-4 space-y-2.5 rounded-xl border border-sky-400/30 bg-slate-950/80 p-3.5 text-left text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-200">
                    {matchResultSummary.mode} Match
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-300">
                    Duration:{' '}
                    {Math.floor(matchResultSummary.durationSec / 60)}m{' '}
                    {matchResultSummary.durationSec % 60}s · vs {oppSnap?.displayName ?? opp.name}
                  </span>
                </div>

                {matchResultSummary.mode === 'ranked' &&
                  typeof mySnap?.eloBefore === 'number' &&
                  typeof mySnap?.eloAfter === 'number' && (
                    <div className="flex items-center justify-between rounded-lg border border-amber-400/35 bg-amber-950/30 px-3 py-2 font-mono-num">
                      <span className="text-amber-200 font-semibold">Ranked ELO</span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-300">{mySnap.eloBefore}</span>
                        <span className="text-slate-500">→</span>
                        <span className="font-bold text-white">{mySnap.eloAfter}</span>
                        {typeof mySnap.eloDelta === 'number' && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                              mySnap.eloDelta >= 0
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {mySnap.eloDelta >= 0
                              ? `+${mySnap.eloDelta}`
                              : mySnap.eloDelta}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                {matchResultSummary.tournamentProgressionNote && (
                  <div className="rounded-lg border border-purple-400/35 bg-purple-950/30 px-3 py-2 text-purple-100">
                    <div className="font-bold text-purple-200">Tournament Progression</div>
                    <div className="mt-0.5 text-[11px]">{matchResultSummary.tournamentProgressionNote}</div>
                  </div>
                )}

                {unlockedAchs.length > 0 && (
                  <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/30 px-3 py-2 text-emerald-100">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                      <Award className="h-3.5 w-3.5" />
                      <span>Multiplayer Achievements Unlocked!</span>
                    </div>
                    <div className="mt-1 space-y-0.5 text-[11px]">
                      {unlockedAchs.map((ach) => (
                        <div key={ach.id}>
                          • <strong>{ach.title}</strong>
                          {ach.rewardBits > 0 ? ` (+${ach.rewardBits} Bits)` : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              );
            })()}

            {!isSpectator && matchRewards && (
              <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-slate-950/75 p-3.5 text-left text-xs">
                <div className="flex items-center justify-between font-mono-num font-bold text-amber-300">
                  <span>Match Rewards</span>
                  <span>+{matchRewards.bitsGain} Bits · +{matchRewards.xpGain} XP</span>
                </div>

                {matchRewards.unlockedFriendName && (
                  <div className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 font-semibold text-rose-200">
                    Friend Unlocked: {matchRewards.unlockedFriendName}
                  </div>
                )}

                {matchRewards.unlockedCardNames.length > 0 && (
                  <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1.5 text-sky-100">
                    <div className="font-semibold text-sky-300">Cards Unlocked From Rival Deck</div>
                    <div className="mt-0.5 text-[11px]">{matchRewards.unlockedCardNames.join(', ')}</div>
                  </div>
                )}

                {matchRewards.unlockedCosmetics.length > 0 && (
                  <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-amber-100">
                    <div className="font-semibold text-amber-300">Cosmetics &amp; Skins Unlocked</div>
                    <div className="mt-0.5 text-[11px]">
                      {matchRewards.unlockedCosmetics
                        .map((id) => {
                          const skin = getSkinSpec(id);
                          if (skin) return `${skin.label} (${skin.rarity} Skin)`;
                          return getCosmeticSpec('accessory', id)?.label ?? getCosmeticSpec('outfit', id)?.label ?? id;
                        })
                        .join(', ')}
                    </div>
                  </div>
                )}

                {(matchRewards.advancedChapterTo || matchRewards.unlockedLocations.length > 0) && (
                  <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-100">
                    <div className="font-semibold text-emerald-300">
                      {matchRewards.advancedChapterTo
                        ? `Story Advanced to Chapter ${matchRewards.advancedChapterTo}!`
                        : 'New Region Unlocked!'}
                    </div>
                    {matchRewards.unlockedLocations.length > 0 && (
                      <div className="mt-0.5 text-[11px]">
                        Unlocked:{' '}
                        {matchRewards.unlockedLocations
                          .map((lid) => EQUESTRIA_LOCATIONS.find((l) => l.id === lid)?.name ?? lid)
                          .join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {matchRewards.explorerCompletedNow && (
                  <div className="rounded-lg border border-amber-300/60 bg-amber-500/20 px-2.5 py-2 font-bold text-amber-200">
                    Explorer Mode Complete! Claimed Royal Alicorn Tiara &amp; Grand Explorer Cape!
                  </div>
                )}
              </div>
            )}

            {/* Rematch Flow for Online PvP */}
            {!isSpectator && isOnlinePvp && (onRequestRematch || onRespondRematch) && (
              <div className="mt-4 space-y-2">
                {rematchOffer?.status === 'pending' && rematchOffer.fromPlayerId !== me.playerId ? (
                  <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/40 p-3 space-y-2">
                    <div className="text-xs font-bold text-emerald-200">
                      {rematchOffer.fromDisplayName} wants a Rematch!
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onRespondRematch?.('accept')}
                        className="min-h-[40px] rounded-lg bg-emerald-500 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Accept Rematch
                      </button>
                      <button
                        type="button"
                        onClick={() => onRespondRematch?.('decline')}
                        className="min-h-[40px] rounded-lg border border-white/15 bg-white/5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ) : rematchOffer?.status === 'pending' && rematchOffer.fromPlayerId === me.playerId ? (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-950/30 px-3 py-2 text-xs font-semibold text-amber-200">
                    Rematch offer sent — waiting for {opp.name} to respond…
                  </div>
                ) : rematchOffer?.status === 'declined' ? (
                  <div className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
                    Rematch declined.
                  </div>
                ) : opponentConnected && onRequestRematch ? (
                  <button
                    type="button"
                    onClick={onRequestRematch}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/20 text-xs font-bold text-emerald-100 hover:bg-emerald-500/30"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Request Rematch (New Match)</span>
                  </button>
                ) : null}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2">
              {!isSpectator && isOnlinePvp && (() => {
                const oppSeatIdx: 0 | 1 = mySeatIndex === 0 ? 1 : 0;
                const resolvedOppUserId =
                  opponentUserId ?? matchResultSummary?.players[oppSeatIdx]?.userId;
                return (
                <div className="grid grid-cols-2 gap-2">
                  {resolvedOppUserId && onViewOpponentProfile && (
                    <button
                      type="button"
                      onClick={() => onViewOpponentProfile(resolvedOppUserId)}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-slate-100 hover:bg-white/10"
                    >
                      <User className="h-3.5 w-3.5 text-sky-300" />
                      <span>Opponent Profile</span>
                    </button>
                  )}
                  {onViewMatchHistory && (
                    <button
                      type="button"
                      onClick={onViewMatchHistory}
                      className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-semibold text-slate-100 hover:bg-white/10"
                    >
                      <History className="h-3.5 w-3.5 text-amber-300" />
                      <span>Match History</span>
                    </button>
                  )}
                </div>
                );
              })()}

              {!isSpectator && !isOnlinePvp && postBattleSuggestion && onExecutePostBattleRedirect && (
                <button
                  type="button"
                  onClick={() => onExecutePostBattleRedirect(postBattleSuggestion)}
                  className="flex min-h-[48px] w-full flex-col items-center justify-center rounded-xl bg-emerald-500 px-4 py-2 text-slate-950 hover:bg-emerald-400"
                >
                  <span className="text-sm font-bold">{postBattleSuggestion.label}</span>
                  <span className="text-[11px] font-medium text-slate-950/80">
                    {postBattleSuggestion.description}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => (isSpectator && onLeaveSpectate ? onLeaveSpectate() : onExitArena())}
                className={`min-h-[46px] w-full rounded-xl text-sm font-bold ${
                  !isSpectator && !isOnlinePvp && postBattleSuggestion && onExecutePostBattleRedirect
                    ? 'border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {isSpectator
                  ? 'Leave Spectating'
                  : isOnlinePvp
                    ? 'Return to Multiplayer Arena'
                    : 'Return to Equestria'}
              </button>
            </div>
          </div>
        </div>
      )}

      {!isSpectator && !diceDismissed && gameState.diceRoll && gameState.phase !== 'GAME_OVER' && (
        <DiceRollIntroModal
          diceRoll={gameState.diceRoll}
          mySeatIndex={mySeatIndex}
          myName={me.name}
          oppName={opp.name}
          reducedMotion={save.settings.reducedMotion}
          onConfirmStart={() => setDiceDismissed(true)}
        />
      )}

      {!isSpectator &&
        gameState.phase === 'MULLIGAN' &&
        diceDismissed &&
        !(isTutorialMatch && showTutorialCoach && activeLesson === 1) && (
          <MulliganModal
            gameState={gameState}
            mySeatIndex={mySeatIndex}
            customImages={customImages}
            isTutorial={isTutorialMatch}
            tutorialDeckName={tutorialDeckProfile?.deckName}
            tutorialInspectedCard={inspectedOpeningCard}
            onTutorialCardInspected={() => setInspectedOpeningCard(true)}
            onInspectCard={onInspectCard}
            onDispatchAction={dispatchAction}
          />
        )}

      {activeBoardDecision && <div className="h-32 shrink-0" aria-hidden="true" />}

      {!isSpectator && gameState.pendingDecision && (
        <PendingDecisionModal
          decision={gameState.pendingDecision}
          gameState={gameState}
          mySeatIndex={mySeatIndex}
          customImages={customImages}
          onInspectCard={onInspectCard}
          onDispatchAction={dispatchAction}
        />
      )}

      {illegalNotice && (!isTutorialMatch || !showTutorialCoach) && (
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl border border-rose-400/55 bg-[#1b102c]/95 px-3.5 py-2.5 text-xs text-rose-100 shadow-2xl">
          <div className="flex items-start justify-between gap-2">
            <span>{illegalNotice}</span>
            <button
              type="button"
              onClick={() => setIllegalNotice(null)}
              className="shrink-0 rounded px-1.5 text-[11px] text-rose-200 hover:bg-white/10"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {showRulesModal && <RulesQuickReferenceModal onClose={() => setShowRulesModal(false)} />}

      {retirementModalOwner && (
        <RetirementPileModal
          ownerName={retirementModalOwner === 'me' ? me.name : opp.name}
          isOpponent={retirementModalOwner === 'opp'}
          cardIds={retirementModalOwner === 'me' ? me.retirementArea : opp.retirementArea}
          customImages={customImages}
          onInspectCard={onInspectCard}
          onClose={() => setRetirementModalOwner(null)}
        />
      )}

      {deckZoneInfoModal && (
        <DeckZoneSummaryModal
          ownerName={deckZoneInfoModal.owner === 'me' ? me.name : opp.name}
          isOpponent={deckZoneInfoModal.owner === 'opp'}
          zone={deckZoneInfoModal.zone}
          remainingCount={
            deckZoneInfoModal.owner === 'me'
              ? deckZoneInfoModal.zone === 'main'
                ? me.mainDeck.length
                : me.sceneDeck.length
              : deckZoneInfoModal.zone === 'main'
                ? opp.mainDeck.length
                : opp.sceneDeck.length
          }
          sleeveId={deckZoneInfoModal.owner === 'me' ? mySleeveId : oppSleeveId}
          onClose={() => setDeckZoneInfoModal(null)}
        />
      )}

      <FlyingCardOverlay
        animations={flyingAnimations}
        customImages={customImages}
        reducedMotion={save.settings.reducedMotion}
      />

      <BattleVfxLayer events={vfxEvents} reducedMotion={save.settings.reducedMotion} />
    </div>
  );
};

export const BattleArenaScreen = React.memo(BattleArenaScreenInner);

