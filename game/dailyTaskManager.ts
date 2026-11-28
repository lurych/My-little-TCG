import { DAILY_MISSIONS } from '../data/campaign/storyCampaign.ts';
import { EQUESTRIA_LOCATIONS } from '../data/locations/equestriaLocations.ts';
import type {
  ActiveDailyTask,
  DailyTaskCategory,
  DailyTaskCycleState,
  DailyTaskKind,
  LocationId,
  NpcDailyInteractionRecord,
  PlayerSaveState,
} from '../types/rpg.ts';

/** Exact 24-hour rolling refresh interval in milliseconds (86,400,000 ms). */
export const DAILY_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const DAILY_ACTIVE_TASK_COUNT = 3;

let authoritativeClockOverride: (() => number) | null = null;

/**
 * Returns authoritative epoch time in milliseconds.
 * On the server this is always the server's clock (or a test-injected deterministic clock).
 */
export function getAuthoritativeNowMs(): number {
  return authoritativeClockOverride ? authoritativeClockOverride() : Date.now();
}

/**
 * Allows automated tests to drive exact rolling 24-hour clock scenarios deterministically
 * without waiting real-world hours or mutating global Date.
 */
export function setAuthoritativeClockForTests(clockFn: (() => number) | null): void {
  authoritativeClockOverride = clockFn;
}

export interface DailyTaskPoolEntry {
  id: string;
  title: string;
  description: string;
  kind: DailyTaskKind;
  category: DailyTaskCategory;
  target: number;
  rewardBits: number;
  rewardXp: number;
  targetLocationId?: LocationId;
  targetNpcId?: string;
  isEligible: (save: PlayerSaveState) => boolean;
}

function hasUndiscoveredPoiInUnlockedLocation(save: PlayerSaveState): boolean {
  const discovered = new Set(save.discoveredPois ?? []);
  for (const loc of EQUESTRIA_LOCATIONS) {
    if (!save.unlockedLocations.includes(loc.id)) continue;
    if (loc.pois.some((p) => !discovered.has(p.id))) return true;
  }
  return false;
}

export const DAILY_TASK_POOL: DailyTaskPoolEntry[] = [
  // Combat & Dueling
  {
    id: 'daily-duel',
    title: 'Win 2 TCG Matches',
    description: 'Claim victory in any 2 Story, Explorer, Arena, or Online duels.',
    kind: 'win_match',
    category: 'combat',
    target: 2,
    rewardBits: 120,
    rewardXp: 80,
    isEligible: () => true,
  },
  {
    id: 'daily-play-matches',
    title: 'Play 2 Kayou Matches',
    description: 'Complete 2 matches of any mode to sharpen your strategy.',
    kind: 'play_match',
    category: 'combat',
    target: 2,
    rewardBits: 85,
    rewardXp: 65,
    isEligible: () => true,
  },
  {
    id: 'daily-swift-victory',
    title: 'Score a Duel Victory',
    description: 'Win 1 match against any Equestria challenger or online rival.',
    kind: 'win_match',
    category: 'combat',
    target: 1,
    rewardBits: 75,
    rewardXp: 55,
    isEligible: () => true,
  },

  // Collection & Deckbuilding
  {
    id: 'daily-pack',
    title: 'Open 1 Booster Pack',
    description: 'Crack open any booster pack to expand your Kayou collection.',
    kind: 'open_pack',
    category: 'collection',
    target: 1,
    rewardBits: 65,
    rewardXp: 45,
    isEligible: () => true,
  },
  {
    id: 'daily-deck-tinker',
    title: 'Refine a Saved Deck',
    description: 'Save or update a legal deck in the Deck Builder.',
    kind: 'build_deck',
    category: 'collection',
    target: 1,
    rewardBits: 75,
    rewardXp: 55,
    isEligible: () => true,
  },

  // Social & Friendship
  {
    id: 'daily-social',
    title: 'Chat with 2 Friends in Equestria',
    description: 'Speak with 2 characters across your unlocked towns.',
    kind: 'talk_npc',
    category: 'social',
    target: 2,
    rewardBits: 75,
    rewardXp: 50,
    isEligible: () => true,
  },
  {
    id: 'daily-friendship-bond',
    title: 'Deepen an Equestria Bond',
    description: 'Earn Friendship points by chatting or dueling with any Equestria friend.',
    kind: 'friendship_gain',
    category: 'social',
    target: 1,
    rewardBits: 80,
    rewardXp: 60,
    isEligible: () => true,
  },

  // Exploration (strictly progression-gated to unlocked regions & available landmarks!)
  {
    id: 'daily-explore-travel',
    title: 'Journey Across Equestria',
    description: 'Visit 2 unlocked regions on the World Map.',
    kind: 'visit_location',
    category: 'exploration',
    target: 2,
    rewardBits: 70,
    rewardXp: 50,
    isEligible: (save) => (save.unlockedLocations?.length ?? 1) >= 2,
  },
  {
    id: 'daily-discover-landmark',
    title: 'Chart a New Landmark',
    description: 'Inspect an undiscovered Point of Interest in an unlocked region.',
    kind: 'discover_poi',
    category: 'exploration',
    target: 1,
    rewardBits: 95,
    rewardXp: 70,
    isEligible: (save) => hasUndiscoveredPoiInUnlockedLocation(save),
  },
  {
    id: 'daily-heartlands-stroll',
    title: 'Heartlands Orchard Check-In',
    description: 'Travel to Sweet Apple Acres in the Heartlands to check on the harvest.',
    kind: 'visit_location',
    category: 'exploration',
    target: 1,
    rewardBits: 75,
    rewardXp: 55,
    targetLocationId: 'sweet_apple_acres',
    isEligible: (save) => save.unlockedLocations.includes('sweet_apple_acres'),
  },
  {
    id: 'daily-cloudsdale-patrol',
    title: 'Cloudsdale Sky Patrol',
    description: 'Travel to Cloudsdale to check in with the Upper Skyways.',
    kind: 'visit_location',
    category: 'exploration',
    target: 1,
    rewardBits: 85,
    rewardXp: 60,
    targetLocationId: 'cloudsdale',
    isEligible: (save) => save.unlockedLocations.includes('cloudsdale'),
  },
  {
    id: 'daily-canterlot-visit',
    title: 'Canterlot Archive Check-In',
    description: 'Visit Canterlot atop the central peak to review the royal card scrolls.',
    kind: 'visit_location',
    category: 'exploration',
    target: 1,
    rewardBits: 95,
    rewardXp: 65,
    targetLocationId: 'canterlot',
    isEligible: (save) => save.unlockedLocations.includes('canterlot'),
  },
  {
    id: 'daily-everfree-scout',
    title: 'Wild Everfree Lantern Watch',
    description: 'Venture into The Everfree Forest to survey Wild Everfree’s misty trails.',
    kind: 'visit_location',
    category: 'exploration',
    target: 1,
    rewardBits: 100,
    rewardXp: 70,
    targetLocationId: 'everfree_forest',
    isEligible: (save) => save.unlockedLocations.includes('everfree_forest'),
  },
  {
    id: 'daily-frozen-north-watch',
    title: 'Frozen North Aurora Watch',
    description: 'Travel to The Crystal Empire in the Frozen North to monitor the Crystal Heart.',
    kind: 'visit_location',
    category: 'exploration',
    target: 1,
    rewardBits: 110,
    rewardXp: 75,
    targetLocationId: 'crystal_empire',
    isEligible: (save) => save.unlockedLocations.includes('crystal_empire'),
  },

  // Progression / Quests (only offered if player still has incomplete unlocked quests)
  {
    id: 'daily-quest-milestone',
    title: 'Complete an Equestria Quest',
    description: 'Complete and claim any Main, Side, Exploration, or Character quest.',
    kind: 'complete_quest',
    category: 'progression',
    target: 1,
    rewardBits: 110,
    rewardXp: 85,
    isEligible: (save) => (save.completedQuests?.length ?? 0) < 30,
  },
];

export function getDailyTaskPoolEntry(taskId: string): DailyTaskPoolEntry | undefined {
  return DAILY_TASK_POOL.find((t) => t.id === taskId);
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function toActiveTask(entry: DailyTaskPoolEntry, initialProgress = 0, claimed = false): ActiveDailyTask {
  return {
    id: entry.id,
    title: entry.title,
    description: entry.description,
    kind: entry.kind,
    category: entry.category,
    target: entry.target,
    progress: Math.min(entry.target, Math.max(0, initialProgress)),
    rewardBits: entry.rewardBits,
    rewardXp: entry.rewardXp,
    claimed,
    targetLocationId: entry.targetLocationId,
    targetNpcId: entry.targetNpcId,
  };
}

/**
 * Picks 3 diverse, progression-appropriate daily tasks for the player.
 * - Never assigns a task requiring locked locations or exhausted landmarks.
 * - Avoids repeating tasks from previousTaskIds whenever enough eligible alternatives exist.
 * - Ensures variety across categories (combat, collection/progression, social/exploration).
 */
export function selectDailyTasksForPlayer(
  save: PlayerSaveState,
  previousTaskIds: string[],
  seedNumber: number
): ActiveDailyTask[] {
  const eligible = DAILY_TASK_POOL.filter((entry) => entry.isEligible(save));
  const prevSet = new Set(previousTaskIds);
  const freshPool = eligible.filter((e) => !prevSet.has(e.id));
  const primaryPool = freshPool.length >= DAILY_ACTIVE_TASK_COUNT ? freshPool : eligible;

  // Deterministic pseudo-random sort seeded by profileId + cycle timestamp
  const ranked = [...primaryPool].sort((a, b) => {
    const ha = hashSeed(`${save.profileId || 'guest'}:${seedNumber}:${a.id}`);
    const hb = hashSeed(`${save.profileId || 'guest'}:${seedNumber}:${b.id}`);
    return ha - hb;
  });

  const chosen: DailyTaskPoolEntry[] = [];
  const usedCategories = new Set<DailyTaskCategory>();
  const usedKinds = new Set<DailyTaskKind>();

  // Pass 1: pick distinct categories & kinds for natural variety
  for (const candidate of ranked) {
    if (chosen.length >= DAILY_ACTIVE_TASK_COUNT) break;
    if (usedCategories.has(candidate.category) || usedKinds.has(candidate.kind)) continue;
    chosen.push(candidate);
    usedCategories.add(candidate.category);
    usedKinds.add(candidate.kind);
  }

  // Pass 2: fill any remaining slots from ranked pool (avoiding duplicate IDs)
  for (const candidate of ranked) {
    if (chosen.length >= DAILY_ACTIVE_TASK_COUNT) break;
    if (chosen.some((c) => c.id === candidate.id)) continue;
    chosen.push(candidate);
  }

  // Pass 3: fallback from full eligible pool if freshPool was smaller than 3
  for (const candidate of eligible) {
    if (chosen.length >= DAILY_ACTIVE_TASK_COUNT) break;
    if (chosen.some((c) => c.id === candidate.id)) continue;
    chosen.push(candidate);
  }

  return chosen.map((e) => toActiveTask(e));
}

/**
 * Builds the starter/migrated 3-task daily cycle while preserving any active legacy progress/claims.
 */
export function createInitialDailyTaskState(
  save: Pick<
    PlayerSaveState,
    'profileId' | 'unlockedLocations' | 'discoveredPois' | 'completedQuests' | 'dailyMissionProgress' | 'dailyMissionsClaimed'
  >,
  nowMs: number,
  preserveLegacyClassicTasks = true
): DailyTaskCycleState {
  const anchor = Math.max(0, Math.floor(nowMs));
  const legacyProg = save.dailyMissionProgress ?? {};
  const legacyClaimed = new Set(save.dailyMissionsClaimed ?? []);

  let activeTasks: ActiveDailyTask[];
  if (preserveLegacyClassicTasks) {
    // Preserve classic 3 starter tasks on initial creation / v4->v5 migration so active progress & legacy tests stay seamless
    activeTasks = DAILY_MISSIONS.map((dm) => {
      const poolEntry = getDailyTaskPoolEntry(dm.id);
      if (poolEntry) {
        return toActiveTask(poolEntry, legacyProg[dm.id] ?? 0, legacyClaimed.has(dm.id));
      }
      return {
        id: dm.id,
        title: dm.title,
        description: dm.title,
        kind: dm.kind,
        category: dm.kind === 'win_match' ? 'combat' : dm.kind === 'open_pack' ? 'collection' : 'social',
        target: dm.target,
        progress: Math.min(dm.target, legacyProg[dm.id] ?? 0),
        rewardBits: dm.rewardBits,
        rewardXp: dm.rewardXp,
        claimed: legacyClaimed.has(dm.id),
      };
    });
  } else {
    activeTasks = selectDailyTasksForPlayer(save as PlayerSaveState, [], anchor);
  }

  return {
    cycleId: `cycle-${anchor}`,
    lastRefreshAt: anchor,
    nextRefreshAt: anchor + DAILY_REFRESH_INTERVAL_MS,
    activeTasks,
    previousTaskIds: [],
    totalDailyCompleted: legacyClaimed.size,
    lastKnownAuthorityAt: anchor,
  };
}

function mirrorLegacyDailyFields(
  save: PlayerSaveState,
  cycle: DailyTaskCycleState
): Pick<PlayerSaveState, 'dailyMissionsDate' | 'dailyMissionProgress' | 'dailyMissionsClaimed' | 'dailyTaskState'> {
  const progressMap: Record<string, number> = {};
  const claimedList: string[] = [];
  for (const task of cycle.activeTasks) {
    if (task.progress > 0) progressMap[task.id] = task.progress;
    if (task.claimed) claimedList.push(task.id);
  }
  const dateLabel = new Date(cycle.lastRefreshAt).toISOString().slice(0, 10);
  return {
    dailyMissionsDate: dateLabel,
    dailyMissionProgress: progressMap,
    dailyMissionsClaimed: claimedList,
    dailyTaskState: cycle,
  };
}

function sanitizeActiveTask(raw: Partial<ActiveDailyTask>): ActiveDailyTask | null {
  if (!raw || typeof raw.id !== 'string') return null;
  const pool = getDailyTaskPoolEntry(raw.id);
  const target = typeof raw.target === 'number' && raw.target > 0 ? Math.floor(raw.target) : pool?.target ?? 1;
  const progress =
    typeof raw.progress === 'number' && Number.isFinite(raw.progress)
      ? Math.max(0, Math.min(target, Math.floor(raw.progress)))
      : 0;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title ? raw.title : pool?.title ?? raw.id,
    description: typeof raw.description === 'string' && raw.description ? raw.description : pool?.description ?? '',
    kind: (raw.kind ?? pool?.kind ?? 'win_match') as DailyTaskKind,
    category: (raw.category ?? pool?.category ?? 'combat') as DailyTaskCategory,
    target,
    progress,
    rewardBits: typeof raw.rewardBits === 'number' && raw.rewardBits >= 0 ? raw.rewardBits : pool?.rewardBits ?? 75,
    rewardXp: typeof raw.rewardXp === 'number' && raw.rewardXp >= 0 ? raw.rewardXp : pool?.rewardXp ?? 50,
    claimed: Boolean(raw.claimed),
    claimedAt: typeof raw.claimedAt === 'number' ? raw.claimedAt : undefined,
    targetLocationId: raw.targetLocationId ?? pool?.targetLocationId,
    targetNpcId: raw.targetNpcId ?? pool?.targetNpcId,
  };
}

/**
 * Evaluates and synchronizes the player's rolling 24-hour daily task cycle against authoritative time.
 *
 * Guarantees:
 * 1. Exact 24-hour interval (86,400,000 ms) from `lastRefreshAt` — NEVER resets at local calendar midnight or timezone change.
 * 2. Monotonic time guard prevents clock rollback exploits in offline/guest mode.
 * 3. Offline players returning after >=24h (or days later) get ONE clean refresh anchored to `effectiveNow`.
 * 4. Calling repeatedly within the 24h window is a pure no-op (`refreshed: false`).
 */
export function syncDailyTaskCycle(
  save: PlayerSaveState,
  nowMs: number = getAuthoritativeNowMs(),
  options?: { isAuthoritativeServer?: boolean }
): { save: PlayerSaveState; refreshed: boolean; remainingMs: number } {
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : Date.now();
  const existing = save.dailyTaskState;

  // Case 1: Missing dailyTaskState (fresh save or legacy pre-v5 migration)
  if (!existing || !Array.isArray(existing.activeTasks) || existing.activeTasks.length === 0) {
    const initialized = createInitialDailyTaskState(save, safeNow, true);
    const mirrored = mirrorLegacyDailyFields(save, initialized);
    return {
      save: { ...save, ...mirrored },
      refreshed: false,
      remainingMs: DAILY_REFRESH_INTERVAL_MS,
    };
  }

  // Monotonic watermark: for non-server (client/guest) evaluation, never let a rolled-back device clock
  // move effective time earlier than the highest timestamp previously observed, nor jump-forge early resets.
  const prevWatermark = typeof existing.lastKnownAuthorityAt === 'number' ? existing.lastKnownAuthorityAt : existing.lastRefreshAt;
  const effectiveNow = options?.isAuthoritativeServer ? safeNow : Math.max(safeNow, prevWatermark);

  const lastRefreshAt =
    typeof existing.lastRefreshAt === 'number' && Number.isFinite(existing.lastRefreshAt) && existing.lastRefreshAt > 0
      ? Math.floor(existing.lastRefreshAt)
      : effectiveNow;
  // Always derive nextRefreshAt strictly as lastRefreshAt + 24h to prevent tampered shorter intervals
  const nextRefreshAt = lastRefreshAt + DAILY_REFRESH_INTERVAL_MS;

  // Case 2: Exact 24 hours have NOT elapsed -> preserve active tasks, progress, and claimed state untouched
  if (effectiveNow < nextRefreshAt) {
    const sanitizedTasks = existing.activeTasks
      .map((t) => sanitizeActiveTask(t))
      .filter((t): t is ActiveDailyTask => Boolean(t));

    // Reconcile any legacy map updates (e.g., tests directly setting dailyMissionProgress['daily-duel'] = 2)
    let needsSync = false;
    const syncedTasks = sanitizedTasks.map((t) => {
      const legacyProg = save.dailyMissionProgress?.[t.id] ?? 0;
      const legacyClaimed = save.dailyMissionsClaimed?.includes(t.id) ?? false;
      const mergedProg = Math.min(t.target, Math.max(t.progress, legacyProg));
      const mergedClaimed = t.claimed || legacyClaimed;
      if (mergedProg !== t.progress || mergedClaimed !== t.claimed) {
        needsSync = true;
        return { ...t, progress: mergedProg, claimed: mergedClaimed };
      }
      return t;
    });

    const normalizedCycle: DailyTaskCycleState = {
      cycleId: existing.cycleId || `cycle-${lastRefreshAt}`,
      lastRefreshAt,
      nextRefreshAt,
      activeTasks: syncedTasks,
      previousTaskIds: Array.isArray(existing.previousTaskIds) ? existing.previousTaskIds.slice(0, 6) : [],
      totalDailyCompleted:
        typeof existing.totalDailyCompleted === 'number' && Number.isFinite(existing.totalDailyCompleted)
          ? Math.max(0, Math.floor(existing.totalDailyCompleted))
          : syncedTasks.filter((t) => t.claimed).length,
      lastKnownAuthorityAt: Math.max(prevWatermark, effectiveNow),
    };

    if (!needsSync && existing.nextRefreshAt === nextRefreshAt && existing.lastKnownAuthorityAt === normalizedCycle.lastKnownAuthorityAt) {
      return {
        save,
        refreshed: false,
        remainingMs: nextRefreshAt - effectiveNow,
      };
    }

    const mirrored = mirrorLegacyDailyFields(save, normalizedCycle);
    return {
      save: { ...save, ...mirrored },
      refreshed: false,
      remainingMs: nextRefreshAt - effectiveNow,
    };
  }

  // Case 3: Exact >= 24 hours elapsed -> perform ONE clean rolling refresh anchored at effectiveNow
  const previousIds = existing.activeTasks.map((t) => t.id);
  const freshTasks = selectDailyTasksForPlayer(save, previousIds, effectiveNow);
  const refreshedCycle: DailyTaskCycleState = {
    cycleId: `cycle-${effectiveNow}`,
    lastRefreshAt: effectiveNow,
    nextRefreshAt: effectiveNow + DAILY_REFRESH_INTERVAL_MS,
    activeTasks: freshTasks,
    previousTaskIds: previousIds,
    totalDailyCompleted:
      typeof existing.totalDailyCompleted === 'number' && Number.isFinite(existing.totalDailyCompleted)
        ? Math.max(0, Math.floor(existing.totalDailyCompleted))
        : 0,
    lastKnownAuthorityAt: effectiveNow,
  };

  const mirrored = mirrorLegacyDailyFields(save, refreshedCycle);
  return {
    save: { ...save, ...mirrored },
    refreshed: true,
    remainingMs: DAILY_REFRESH_INTERVAL_MS,
  };
}

/**
 * Records progress toward matching active daily tasks for an in-game gameplay event.
 */
export function recordDailyTaskProgressInSave(
  save: PlayerSaveState,
  event: {
    kind: DailyTaskKind;
    amount?: number;
    locationId?: LocationId;
    npcId?: string;
  },
  nowMs: number = getAuthoritativeNowMs()
): { save: PlayerSaveState; newlyCompletedTasks: ActiveDailyTask[] } {
  const synced = syncDailyTaskCycle(save, nowMs).save;
  const cycle = synced.dailyTaskState;
  if (!cycle) return { save: synced, newlyCompletedTasks: [] };

  const amount = Math.max(1, Math.floor(event.amount ?? 1));
  let changed = false;
  const newlyCompletedTasks: ActiveDailyTask[] = [];

  const updatedTasks = cycle.activeTasks.map((task) => {
    if (task.claimed) return task;
    if (task.kind !== event.kind) return task;
    if (task.targetLocationId && event.locationId && task.targetLocationId !== event.locationId) {
      return task;
    }
    if (task.targetLocationId && !event.locationId) {
      return task;
    }
    if (task.targetNpcId && event.npcId && task.targetNpcId !== event.npcId) {
      return task;
    }
    const nextProg = Math.min(task.target, task.progress + amount);
    if (nextProg === task.progress) return task;
    changed = true;
    const updated = { ...task, progress: nextProg };
    if (task.progress < task.target && nextProg >= task.target) {
      newlyCompletedTasks.push(updated);
    }
    return updated;
  });

  if (!changed) {
    return { save: synced, newlyCompletedTasks: [] };
  }

  const nextCycle: DailyTaskCycleState = {
    ...cycle,
    activeTasks: updatedTasks,
  };
  const mirrored = mirrorLegacyDailyFields(synced, nextCycle);
  return {
    save: { ...synced, ...mirrored },
    newlyCompletedTasks,
  };
}

/**
 * Authoritatively reconciles an incoming client save's daily task state against the server's
 * authoritative clock and stored daily cycle.
 *
 * Security & Reliability Guarantees:
 * - Client CANNOT manipulate device clock/timezone to force an early refresh before server's `nextRefreshAt`.
 * - Client CANNOT alter `lastRefreshAt`, `nextRefreshAt`, `cycleId`, `activeTasks`, or clear `claimed` flags.
 * - Legitimate gameplay progress (up to task.target) made on the active cycle IS preserved cleanly.
 * - If >= 24h have elapsed on the authoritative server clock, the server performs the single clean refresh.
 */
export function mergeClientDailyStateAuthoritatively(
  serverSave: PlayerSaveState | null,
  incomingSave: PlayerSaveState,
  serverNowMs: number = getAuthoritativeNowMs()
): PlayerSaveState {
  if (!serverSave) {
    // First save stored for a newly registered account: anchor timestamps strictly to server clock
    const anchored = createInitialDailyTaskState(incomingSave, serverNowMs, true);
    const incomingTasks = incomingSave.dailyTaskState?.activeTasks ?? [];
    if (incomingTasks.length > 0) {
      anchored.activeTasks = incomingTasks
        .map((t) => sanitizeActiveTask(t))
        .filter((t): t is ActiveDailyTask => Boolean(t))
        .slice(0, DAILY_ACTIVE_TASK_COUNT);
      anchored.totalDailyCompleted = Math.max(
        anchored.totalDailyCompleted,
        incomingSave.dailyTaskState?.totalDailyCompleted ?? 0
      );
    }
    const mirrored = mirrorLegacyDailyFields(incomingSave, anchored);
    const mergedNpcDailies = mergeClientNpcDailyStateAuthoritatively(null, incomingSave, serverNowMs);
    return { ...incomingSave, ...mirrored, dailyNpcInteractions: mergedNpcDailies };
  }

  // First evaluate the server's own save against serverNowMs (performs 24h refresh iff serverNowMs >= nextRefreshAt)
  const serverSynced = syncDailyTaskCycle(serverSave, serverNowMs, { isAuthoritativeServer: true });
  const authCycle = serverSynced.save.dailyTaskState!;

  // If server just refreshed into a brand-new 24h cycle, ignore stale client progress from the old cycle
  if (serverSynced.refreshed) {
    const mirrored = mirrorLegacyDailyFields(incomingSave, authCycle);
    const mergedNpcDailies = mergeClientNpcDailyStateAuthoritatively(serverSave, incomingSave, serverNowMs);
    return { ...incomingSave, ...mirrored, dailyNpcInteractions: mergedNpcDailies };
  }

  // Otherwise we are STILL inside the authoritative active cycle:
  // Only accept monotonic progress increments on the exact same cycle's tasks; NEVER allow
  // client to swap tasks, alter timestamps, or clear claimed state.
  const incomingCycle = incomingSave.dailyTaskState;
  const sameCycle = Boolean(incomingCycle && incomingCycle.cycleId === authCycle.cycleId);
  const incomingTaskMap = new Map<string, ActiveDailyTask>();
  if (sameCycle && incomingCycle) {
    for (const t of incomingCycle.activeTasks) {
      incomingTaskMap.set(t.id, t);
    }
  }

  const mergedTasks = authCycle.activeTasks.map((serverTask) => {
    const incTask = incomingTaskMap.get(serverTask.id);
    const legacyIncProg = sameCycle ? (incomingSave.dailyMissionProgress?.[serverTask.id] ?? 0) : 0;
    const candidateProg = Math.max(serverTask.progress, incTask?.progress ?? 0, legacyIncProg);
    return {
      ...serverTask,
      progress: Math.min(serverTask.target, Math.max(0, Math.floor(candidateProg))),
      // Claimed status is strictly monotonic from server (rewards are granted via authoritative claim_daily)
      claimed: serverTask.claimed,
      claimedAt: serverTask.claimedAt,
    };
  });

  const mergedCycle: DailyTaskCycleState = {
    ...authCycle,
    activeTasks: mergedTasks,
    lastKnownAuthorityAt: serverNowMs,
  };
  const mirrored = mirrorLegacyDailyFields(incomingSave, mergedCycle);
  const mergedNpcDailies = mergeClientNpcDailyStateAuthoritatively(
    serverSave,
    incomingSave,
    serverNowMs
  );
  return { ...incomingSave, ...mirrored, dailyNpcInteractions: mergedNpcDailies };
}

export function getActiveDailyTasks(save: PlayerSaveState): ActiveDailyTask[] {
  if (save.dailyTaskState && Array.isArray(save.dailyTaskState.activeTasks) && save.dailyTaskState.activeTasks.length > 0) {
    return save.dailyTaskState.activeTasks;
  }
  return DAILY_MISSIONS.map((dm) => {
    const pool = getDailyTaskPoolEntry(dm.id);
    return {
      id: dm.id,
      title: dm.title,
      description: pool?.description ?? dm.title,
      kind: dm.kind,
      category: pool?.category ?? 'combat',
      target: dm.target,
      progress: Math.min(dm.target, save.dailyMissionProgress?.[dm.id] ?? 0),
      rewardBits: dm.rewardBits,
      rewardXp: dm.rewardXp,
      claimed: Boolean(save.dailyMissionsClaimed?.includes(dm.id)),
    };
  });
}

export function getDailyRewardId(save: PlayerSaveState, taskId: string): string {
  const cycleKey = save.dailyTaskState?.cycleId || save.dailyMissionsDate || 'cycle-default';
  return `daily:${cycleKey}:${taskId}`;
}

export function formatDailyCountdown(
  nextRefreshAt: number | undefined,
  nowMs: number
): {
  remainingMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
  isDue: boolean;
} {
  if (!nextRefreshAt || !Number.isFinite(nextRefreshAt)) {
    return { remainingMs: DAILY_REFRESH_INTERVAL_MS, hours: 24, minutes: 0, seconds: 0, formatted: '24:00:00', isDue: false };
  }
  const remainingMs = Math.max(0, Math.floor(nextRefreshAt - nowMs));
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    remainingMs,
    hours,
    minutes,
    seconds,
    formatted: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
    isDue: remainingMs <= 0,
  };
}

// ============================================================================
// ROLLING 24-HOUR DAILY NPC CONVERSATION & INTERACTION REFRESH SYSTEM
// ============================================================================

/** Standard rolling 24-hour per-NPC refresh interval (identical policy to Daily Tasks). */
export const NPC_DAILY_REFRESH_INTERVAL_MS = DAILY_REFRESH_INTERVAL_MS;

export interface NpcDailyInteractionStatus {
  npcId: string;
  available: boolean;
  completedToday: boolean;
  lastInteractionAt: number | null;
  nextAvailableAt: number | null;
  remainingMs: number;
  formattedCountdown: string;
  totalDailyInteractions: number;
  lastTopicId?: string;
}

export function getDailyNpcInteractionRewardId(npcId: string, interactionTimestamp: number): string {
  return `daily_npc:${npcId}:${Math.floor(interactionTimestamp)}`;
}

export function sanitizeNpcDailyInteractions(
  raw: unknown,
  clampMaxNowMs?: number
): Record<string, NpcDailyInteractionRecord> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, NpcDailyInteractionRecord> = {};
  for (const [npcId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!npcId || !val || typeof val !== 'object') continue;
    const rec = val as Partial<NpcDailyInteractionRecord>;
    const rawLast =
      typeof rec.lastInteractionAt === 'number' && Number.isFinite(rec.lastInteractionAt) && rec.lastInteractionAt > 0
        ? Math.floor(rec.lastInteractionAt)
        : 0;
    if (rawLast <= 0) continue;
    const clampedLast =
      typeof clampMaxNowMs === 'number' && Number.isFinite(clampMaxNowMs)
        ? Math.min(rawLast, Math.floor(clampMaxNowMs))
        : rawLast;
    const nextAvailableAt = clampedLast + NPC_DAILY_REFRESH_INTERVAL_MS;
    const totalDailyInteractions =
      typeof rec.totalDailyInteractions === 'number' && Number.isFinite(rec.totalDailyInteractions)
        ? Math.max(1, Math.floor(rec.totalDailyInteractions))
        : 1;
    const lastKnownAuthorityAt =
      typeof rec.lastKnownAuthorityAt === 'number' && Number.isFinite(rec.lastKnownAuthorityAt) && rec.lastKnownAuthorityAt > 0
        ? Math.max(clampedLast, Math.floor(rec.lastKnownAuthorityAt))
        : clampedLast;
    result[npcId] = {
      npcId,
      lastInteractionAt: clampedLast,
      nextAvailableAt,
      totalDailyInteractions,
      lastTopicId: typeof rec.lastTopicId === 'string' && rec.lastTopicId.length > 0 ? rec.lastTopicId : undefined,
      lastKnownAuthorityAt,
    };
  }
  return result;
}

/**
 * Evaluates whether an NPC's daily conversation/check-in is available right now.
 * Enforces an exact rolling 24-hour window from lastInteractionAt and guards against
 * backward clock tampering via lastKnownAuthorityAt.
 */
export function getNpcDailyInteractionStatus(
  save: Pick<PlayerSaveState, 'dailyNpcInteractions'>,
  npcId: string,
  nowMs: number = getAuthoritativeNowMs()
): NpcDailyInteractionStatus {
  const rec = save.dailyNpcInteractions?.[npcId];
  if (!rec || !Number.isFinite(rec.lastInteractionAt) || rec.lastInteractionAt <= 0) {
    return {
      npcId,
      available: true,
      completedToday: false,
      lastInteractionAt: null,
      nextAvailableAt: null,
      remainingMs: 0,
      formattedCountdown: '00:00:00',
      totalDailyInteractions: 0,
    };
  }

  const effectiveNow = Math.max(nowMs, rec.lastKnownAuthorityAt ?? 0, rec.lastInteractionAt);
  const nextAvailableAt = rec.lastInteractionAt + NPC_DAILY_REFRESH_INTERVAL_MS;
  const remainingMs = Math.max(0, nextAvailableAt - effectiveNow);
  const available = remainingMs <= 0;
  const countdown = formatDailyCountdown(nextAvailableAt, effectiveNow);

  return {
    npcId,
    available,
    completedToday: !available,
    lastInteractionAt: rec.lastInteractionAt,
    nextAvailableAt,
    remainingMs,
    formattedCountdown: available ? '00:00:00' : countdown.formatted,
    totalDailyInteractions: Math.max(0, rec.totalDailyInteractions ?? 0),
    lastTopicId: rec.lastTopicId,
  };
}

/**
 * Server-authoritative merge for per-NPC daily interaction records.
 * Prevents clients from resetting, backdating, or erasing active 24h NPC cooldowns across
 * page refreshes, logouts, device switches, or clock tampering.
 */
export function mergeClientNpcDailyStateAuthoritatively(
  serverSave: PlayerSaveState | null,
  incomingSave: PlayerSaveState,
  serverNowMs: number = getAuthoritativeNowMs()
): Record<string, NpcDailyInteractionRecord> {
  const serverMap = sanitizeNpcDailyInteractions(serverSave?.dailyNpcInteractions);
  const incomingMap = sanitizeNpcDailyInteractions(incomingSave.dailyNpcInteractions, serverNowMs);
  const allNpcIds = new Set<string>([...Object.keys(serverMap), ...Object.keys(incomingMap)]);
  const merged: Record<string, NpcDailyInteractionRecord> = {};

  for (const npcId of allNpcIds) {
    const sRec = serverMap[npcId];
    const cRec = incomingMap[npcId];

    if (sRec && !cRec) {
      // Never allow client to erase an existing server NPC daily record
      merged[npcId] = {
        ...sRec,
        lastKnownAuthorityAt: Math.max(sRec.lastKnownAuthorityAt ?? sRec.lastInteractionAt, serverNowMs),
      };
      continue;
    }

    if (!sRec && cRec) {
      // Guest -> Account initial registration or fresh record: clamp timestamp safely to serverNowMs
      const clampedLast = Math.min(cRec.lastInteractionAt, serverNowMs);
      merged[npcId] = {
        npcId,
        lastInteractionAt: clampedLast,
        nextAvailableAt: clampedLast + NPC_DAILY_REFRESH_INTERVAL_MS,
        totalDailyInteractions: Math.max(1, cRec.totalDailyInteractions),
        lastTopicId: cRec.lastTopicId,
        lastKnownAuthorityAt: Math.max(clampedLast, serverNowMs),
      };
      continue;
    }

    if (sRec && cRec) {
      // Keep authoritative server timestamps; never allow client to pull timestamps backward
      const bestLast = Math.max(sRec.lastInteractionAt, Math.min(cRec.lastInteractionAt, serverNowMs));
      merged[npcId] = {
        npcId,
        lastInteractionAt: bestLast,
        nextAvailableAt: bestLast + NPC_DAILY_REFRESH_INTERVAL_MS,
        totalDailyInteractions: Math.max(sRec.totalDailyInteractions, cRec.totalDailyInteractions),
        lastTopicId: bestLast > sRec.lastInteractionAt ? (cRec.lastTopicId ?? sRec.lastTopicId) : (sRec.lastTopicId ?? cRec.lastTopicId),
        lastKnownAuthorityAt: Math.max(sRec.lastKnownAuthorityAt ?? sRec.lastInteractionAt, serverNowMs),
      };
    }
  }

  return merged;
}

