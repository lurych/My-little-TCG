/**
 * Lightweight in-memory image asset status cache.
 * - Prevents repeated failed network retries on broken/missing artwork URLs
 * - Tracks successfully decoded URLs for fast progressive rendering
 * - Reports broken artwork URLs to stabilityMonitor for developer inspection
 */

import { reportCardImageLoadFailure } from '../data/cards/cardArtworkManifest.ts';
import { stabilityMonitor } from './stabilityMonitor.ts';

const MAX_CACHE_ENTRIES = 1500;
const FAILED_URL_RETRY_COOLDOWN_MS = 15_000;
const loadedUrls = new Set<string>();
const failedUrls = new Map<string, number>();

export function isImageUrlKnownFailed(url: string | undefined | null): boolean {
  if (!url) return true;
  const failedAt = failedUrls.get(url);
  if (failedAt === undefined) return false;
  if (Date.now() - failedAt >= FAILED_URL_RETRY_COOLDOWN_MS) {
    failedUrls.delete(url);
    return false;
  }
  return true;
}

export function isImageUrlLoaded(url: string | undefined | null): boolean {
  if (!url) return false;
  return loadedUrls.has(url);
}

export function markImageUrlLoaded(url: string): void {
  if (!url) return;
  failedUrls.delete(url);
  if (loadedUrls.size >= MAX_CACHE_ENTRIES) {
    const first = loadedUrls.values().next().value;
    if (first) loadedUrls.delete(first);
  }
  loadedUrls.add(url);
}

export function markImageUrlFailed(url: string, cardId?: string, cardNumber?: string): void {
  if (!url) return;
  loadedUrls.delete(url);
  if (failedUrls.size >= MAX_CACHE_ENTRIES) {
    const first = failedUrls.keys().next().value;
    if (first) failedUrls.delete(first);
  }
  failedUrls.set(url, Date.now());
  if (cardId) {
    reportCardImageLoadFailure(cardId, url, `Image load error (${cardNumber || cardId})`);
  }
  stabilityMonitor.recordAssetFailure(url, cardId, cardNumber);
}

export function clearImageUrlFailure(url: string): void {
  failedUrls.delete(url);
}

export function clearAllFailedImageUrls(): void {
  failedUrls.clear();
}

export function getImageAssetCacheStats(): { loadedCount: number; failedCount: number } {
  return {
    loadedCount: loadedUrls.size,
    failedCount: failedUrls.size,
  };
}

export function resetImageAssetCacheForTests(): void {
  loadedUrls.clear();
  failedUrls.clear();
}
