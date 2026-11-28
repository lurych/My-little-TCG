import type { PonyAvatar } from './rpg.ts';

export type ChatChannelType = 'lobby' | 'match';

export interface ChatMessage {
  id: string;
  channelType: ChatChannelType;
  roomCode?: string;
  senderId: string;
  senderName: string;
  senderAvatar?: Partial<PonyAvatar> | null;
  text: string;
  createdAt: number;
}

export interface BlockedChatUser {
  userId: string;
  displayName: string;
  blockedAt: number;
}

export interface ChatReportRecord {
  id: string;
  reporterUserId: string;
  reportedUserId: string;
  reportedDisplayName: string;
  channelType: ChatChannelType;
  roomCode?: string;
  messageId: string;
  messageText: string;
  reason: string;
  createdAt: number;
}
