import fs from 'node:fs';
import path from 'node:path';
import type { DeckList } from '../types/card.ts';
import type { GameState } from '../types/game.ts';
import type { CustomRoomFormat, CustomRoomVisibility, VerifiedMatchMode } from '../types/multiplayerHub.ts';

export interface PersistedSeatInfo {
  playerId: string;
  authUserId?: string | null;
  playerName: string;
  deck: DeckList;
  playmatId?: string;
  reconnectToken: string;
  ready?: boolean;
  disconnectedAt?: number | null;
  reconnectDeadlineAt?: number | null;
}

export interface PersistedMultiplayerRoom {
  roomCode: string;
  roomName: string;
  mode: VerifiedMatchMode;
  visibility: CustomRoomVisibility;
  format: CustomRoomFormat;
  allowSpectators: boolean;
  autoStartOnJoin: boolean;
  requireInviteToken?: boolean;
  inviteToken?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: number;
  passwordSalt?: string;
  passwordHash?: string;
  seats: [PersistedSeatInfo | null, PersistedSeatInfo | null];
  state: GameState | null;
  createdAt: number;
  startedAt?: number;
  lastActivityAt?: number;
  appliedActionIds?: string[];
  matchOutcomeRecorded?: boolean;
  tournamentId?: string;
  tournamentMatchId?: string;
  tournamentName?: string;
  allowedUserIds?: string[];
  allowedTournamentUserIds?: [string, string];
}

interface PersistedRoomsEnvelope {
  version: number;
  savedAt: number;
  rooms: PersistedMultiplayerRoom[];
}

export const WAITING_ROOM_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const ACTIVE_MATCH_RESTORE_TTL_MS = 60 * 60 * 1000; // 60 minutes
export const FINISHED_ROOM_TTL_MS = 10 * 60 * 1000; // 10 minutes

let customDataDir: string | null = null;
let lastPersistTimestamp = 0;
let lastPersistError: string | null = null;

export function setRoomPersistenceDataDirForTests(dir: string | null): void {
  customDataDir = dir;
}

function getRoomsFilePath(): { dir: string; file: string } {
  const envDir = process.env.LOE_DATA_DIR ? path.resolve(process.env.LOE_DATA_DIR) : null;
  const dir = customDataDir ?? envDir ?? path.resolve(process.cwd(), '.data');
  return { dir, file: path.join(dir, 'active-multiplayer-rooms.json') };
}

export function saveActiveRoomsSnapshot(roomsList: PersistedMultiplayerRoom[]): boolean {
  const { dir, file } = getRoomsFilePath();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const now = Date.now();
    const filtered = roomsList.filter((room) => {
      const lastAct = room.lastActivityAt ?? room.createdAt;
      if (room.state && room.state.phase === 'GAME_OVER') {
        return now - lastAct <= FINISHED_ROOM_TTL_MS;
      }
      if (room.state) {
        return now - lastAct <= ACTIVE_MATCH_RESTORE_TTL_MS;
      }
      const exp = room.inviteExpiresAt ?? room.createdAt + WAITING_ROOM_TTL_MS;
      return now <= exp && now - lastAct <= WAITING_ROOM_TTL_MS;
    });

    const payload: PersistedRoomsEnvelope = {
      version: 1,
      savedAt: now,
      rooms: filtered,
    };
    const tmpFile = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, file);
    lastPersistTimestamp = now;
    lastPersistError = null;
    return true;
  } catch (err) {
    lastPersistError = err instanceof Error ? err.message : 'Failed writing room snapshot.';
    console.error('[MultiplayerRoomPersistence] Save failed:', err);
    return false;
  }
}

export function loadActiveRoomsSnapshot(): PersistedMultiplayerRoom[] {
  const { file } = getRoomsFilePath();
  if (!fs.existsSync(file)) return [];
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedRoomsEnvelope>;
    if (!Array.isArray(parsed.rooms)) return [];
    const now = Date.now();
    const restored: PersistedMultiplayerRoom[] = [];
    for (const room of parsed.rooms) {
      if (!room || typeof room.roomCode !== 'string' || !Array.isArray(room.seats)) continue;
      const lastAct = room.lastActivityAt ?? room.createdAt ?? now;
      if (room.state && room.state.phase === 'GAME_OVER') {
        if (now - lastAct > FINISHED_ROOM_TTL_MS) continue;
      } else if (room.state) {
        if (now - lastAct > ACTIVE_MATCH_RESTORE_TTL_MS) continue;
      } else {
        const exp = room.inviteExpiresAt ?? (room.createdAt ?? now) + WAITING_ROOM_TTL_MS;
        if (now > exp || now - lastAct > WAITING_ROOM_TTL_MS) continue;
      }
      restored.push(room);
    }
    lastPersistTimestamp = typeof parsed.savedAt === 'number' ? parsed.savedAt : now;
    lastPersistError = null;
    return restored;
  } catch (err) {
    lastPersistError = err instanceof Error ? err.message : 'Failed reading room snapshot.';
    console.error('[MultiplayerRoomPersistence] Load failed:', err);
    return [];
  }
}

export function getRoomPersistenceHealth(): {
  writable: boolean;
  fileExists: boolean;
  lastSavedAt: number | null;
  lastError: string | null;
} {
  const { dir, file } = getRoomsFilePath();
  let writable = false;
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.accessSync(dir, fs.constants.W_OK);
    writable = true;
  } catch {
    writable = false;
  }
  return {
    writable,
    fileExists: fs.existsSync(file),
    lastSavedAt: lastPersistTimestamp || null,
    lastError: lastPersistError,
  };
}
