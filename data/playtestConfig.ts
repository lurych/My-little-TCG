export const PLAYTEST_VERSION = 'Open Playtest v0.9.0';
export const PLAYTEST_BUILD_DATE = '2026-11-16';
export const PLAYTEST_BANNER_SUMMARY =
  'Public browser playtest featuring Kayou MLP TCG v1.3.0 rules, story exploration, 6-layer wardrobe cosmetics, friends & online PvP.';

export interface PlaytestAnnouncement {
  id: string;
  title: string;
  date: string;
  category: 'Update' | 'Focus' | 'Notice';
  body: string;
}

export const PLAYTEST_ANNOUNCEMENTS: PlaytestAnnouncement[] = [
  {
    id: 'pt-090-welcome',
    title: 'Open Browser Playtest v0.9.0 Is Live',
    date: '2026-11-16',
    category: 'Update',
    body: 'Welcome everypony! Play immediately as a Guest on Desktop, Android, or iOS, or create an optional in-game account to sync decks, cosmetics, friends, and chat.',
  },
  {
    id: 'pt-090-rules',
    title: 'Kayou v1.3.0 Match Flow & Cosmetic Wardrobe',
    date: '2026-11-16',
    category: 'Focus',
    body: 'Please test opening Dice Roll, sequential Mulligan bottom-ordering, Turns 1–2 Contact skip, Online PvP room links, and the 6-layer Pony Wardrobe.',
  },
  {
    id: 'pt-090-notice',
    title: 'Playtest Server Notice',
    date: '2026-11-16',
    category: 'Notice',
    body: 'Active live PvP rooms and ladder ELO ratings clear on server restarts. Export a JSON save backup anytime from Profile -> Save Backup.',
  },
];

export type PlaytestReportCategory = 'bug' | 'feedback' | 'multiplayer_connection';

export interface PlaytestConnectionDiagnostics {
  playtestVersion: string;
  currentScreen: string;
  wsStatus?: string;
  wsDetail?: string;
  roomCode?: string | null;
  navigatorOnline: boolean;
  viewport?: string;
  userAgentShort?: string;
  serverHealthOk?: boolean | null;
  serverHealthLatencyMs?: number | null;
  clientTimestamp: number;
}

export interface PlaytestReportPayload {
  category: PlaytestReportCategory;
  title: string;
  details: string;
  stepsToReproduce?: string;
  rating?: number;
  contactNote?: string;
  diagnostics?: PlaytestConnectionDiagnostics;
}
