import {
  EQUESTRIA_LOCATIONS,
  findTravelRoute,
  getLocationById,
} from '../data/locations/equestriaLocations';
import { getNextStoryMilestone, getQuestStatus, getQuestTargetLocation } from './progressionManager';
import { QUESTS } from '../data/campaign/storyCampaign';
import type { LocationId, PlayerSaveState, WorldLocation } from '../types/rpg';

export interface MapPoint {
  x: number; // Percentage 0..100
  y: number; // Percentage 0..100
}

export interface PendingMapJourney {
  fromLocationId: LocationId;
  toLocationId: LocationId;
  targetPoiId?: string | null;
  reason: string;
  newlyUnlocked?: boolean;
}

export interface AvatarJourneyPath {
  fromLocationId: LocationId;
  toLocationId: LocationId;
  targetPoiId?: string | null;
  stops: LocationId[];
  samples: MapPoint[];
  cumulativeLengths: number[];
  totalLength: number;
}

// Deterministic compact satellite offsets around a location's (mapX, mapY) for its Points of Interest.
// Tucked close to the parent landmark so POI jewels never encroach on neighboring Heartlands towns.
const POI_RING_OFFSETS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: -3.5, dy: 3.1 },
  { dx: 3.7, dy: 3.1 },
  { dx: 0.2, dy: -4.2 },
  { dx: -3.7, dy: -2.8 },
];

export function getPoiMapCoords(loc: WorldLocation, poiIndex: number): MapPoint {
  const offset = POI_RING_OFFSETS[poiIndex % POI_RING_OFFSETS.length];
  // Nudge inward near map borders so pins always remain cleanly inside the 16:9 canvas
  const rawX = loc.mapX + offset.dx;
  const rawY = loc.mapY + offset.dy;
  return {
    x: Math.max(5.5, Math.min(94.5, Number(rawX.toFixed(2)))),
    y: Math.max(9.5, Math.min(91.5, Number(rawY.toFixed(2)))),
  };
}

export function getPoiMapCoordsById(poiId: string): { loc: WorldLocation; poiIndex: number; point: MapPoint } | null {
  for (const loc of EQUESTRIA_LOCATIONS) {
    const idx = loc.pois.findIndex((p) => p.id === poiId);
    if (idx >= 0) {
      return { loc, poiIndex: idx, point: getPoiMapCoords(loc, idx) };
    }
  }
  return null;
}

/**
 * Computes a quadratic Bezier control point matching the SVG routes rendered on the map
 * (in map percentage coordinates, where 100% X = 1000 SVG units and 100% Y = 562.5 SVG units).
 */
export function getRouteControlPoint(from: MapPoint, to: MapPoint): MapPoint {
  return {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2 - 2.49,
  };
}

export function sampleQuadraticBezier(from: MapPoint, control: MapPoint, to: MapPoint, segments = 20): MapPoint[] {
  const pts: MapPoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const inv = 1 - t;
    pts.push({
      x: inv * inv * from.x + 2 * inv * t * control.x + t * t * to.x,
      y: inv * inv * from.y + 2 * inv * t * control.y + t * t * to.y,
    });
  }
  return pts;
}

export function buildAvatarJourneyPath(params: {
  startPoint: MapPoint;
  fromLocationId: LocationId;
  toLocationId: LocationId;
  unlockedLocations: readonly LocationId[];
  targetPoiId?: string | null;
}): AvatarJourneyPath {
  const { startPoint, fromLocationId, toLocationId, unlockedLocations, targetPoiId } = params;
  const targetLoc = getLocationById(toLocationId) ?? getLocationById(fromLocationId) ?? EQUESTRIA_LOCATIONS[0];
  const poiMatch = targetPoiId ? getPoiMapCoordsById(targetPoiId) : null;
  const finalPoiPoint = poiMatch && poiMatch.loc.id === targetLoc.id ? poiMatch.point : null;

  // Same-location hop (e.g., trotting between location center and a POI, or POI A -> POI B)
  if (fromLocationId === toLocationId) {
    const dest = finalPoiPoint ?? { x: targetLoc.mapX, y: targetLoc.mapY };
    const dist = Math.hypot(dest.x - startPoint.x, dest.y - startPoint.y);
    const control = dist > 0.2 ? { x: (startPoint.x + dest.x) / 2, y: (startPoint.y + dest.y) / 2 - 1.2 } : dest;
    const samples = dist > 0.2 ? sampleQuadraticBezier(startPoint, control, dest, 18) : [startPoint, dest];
    return finalizeJourneyPath(fromLocationId, toLocationId, [fromLocationId], samples, targetPoiId ?? null);
  }

  // Multi-hop geographical route across unlocked connected roads/skyways
  const route =
    findTravelRoute(fromLocationId, toLocationId, unlockedLocations) ??
    findTravelRoute(fromLocationId, toLocationId) ??
    [fromLocationId, toLocationId];

  const waypointPoints: MapPoint[] = [startPoint];
  for (let i = 1; i < route.length; i++) {
    const loc = getLocationById(route[i]);
    if (loc) waypointPoints.push({ x: loc.mapX, y: loc.mapY });
  }
  if (finalPoiPoint) {
    waypointPoints.push(finalPoiPoint);
  }

  const samples: MapPoint[] = [];
  for (let i = 0; i < waypointPoints.length - 1; i++) {
    const a = waypointPoints[i];
    const b = waypointPoints[i + 1];
    const isFinalPoiHop = Boolean(finalPoiPoint && i === waypointPoints.length - 2);
    const control = isFinalPoiHop
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 1.1 }
      : getRouteControlPoint(a, b);
    const seg = sampleQuadraticBezier(a, control, b, 20);
    if (samples.length > 0) seg.shift();
    samples.push(...seg);
  }

  if (samples.length < 2) {
    samples.push(startPoint, finalPoiPoint ?? { x: targetLoc.mapX, y: targetLoc.mapY });
  }

  return finalizeJourneyPath(fromLocationId, toLocationId, route, samples, targetPoiId ?? null);
}

function finalizeJourneyPath(
  fromLocationId: LocationId,
  toLocationId: LocationId,
  stops: LocationId[],
  samples: MapPoint[],
  targetPoiId: string | null
): AvatarJourneyPath {
  const cumulativeLengths: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < samples.length; i++) {
    const dx = samples[i].x - samples[i - 1].x;
    // Aspect-correct Y for 16:9 canvas so perceived screen speed is uniform in all directions
    const dy = (samples[i].y - samples[i - 1].y) * (9 / 16);
    totalLength += Math.hypot(dx, dy);
    cumulativeLengths.push(totalLength);
  }
  return {
    fromLocationId,
    toLocationId,
    targetPoiId,
    stops,
    samples,
    cumulativeLengths,
    totalLength,
  };
}

export function easeInOutSine(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

export function sampleJourneyAtProgress(
  path: AvatarJourneyPath,
  rawProgress: number,
  applyEase = true
): { x: number; y: number; dx: number; dy: number } {
  const eased = applyEase ? easeInOutSine(rawProgress) : Math.max(0, Math.min(1, rawProgress));
  const { samples, cumulativeLengths, totalLength } = path;
  if (samples.length === 0) return { x: 41, y: 57, dx: 1, dy: 0 };
  if (samples.length === 1 || totalLength <= 0.0001) {
    return { x: samples[samples.length - 1].x, y: samples[samples.length - 1].y, dx: 1, dy: 0 };
  }

  const targetDist = eased * totalLength;
  let idx = 1;
  while (idx < cumulativeLengths.length - 1 && cumulativeLengths[idx] < targetDist) {
    idx++;
  }

  const prevDist = cumulativeLengths[idx - 1];
  const segDist = Math.max(0.0001, cumulativeLengths[idx] - prevDist);
  const localT = Math.max(0, Math.min(1, (targetDist - prevDist) / segDist));
  const a = samples[idx - 1];
  const b = samples[idx];

  return {
    x: a.x + (b.x - a.x) * localT,
    y: a.y + (b.y - a.y) * localT,
    dx: b.x - a.x,
    dy: b.y - a.y,
  };
}

/**
 * Converts sampled journey points (0..100% map space) into an SVG path `d` string
 * in the map overlay's 1000×562.5 viewBox so Framer Motion can animate `pathLength`.
 */
export function buildJourneySvgPathD(samples: readonly MapPoint[], scaleX = 10, scaleY = 5.625): string {
  if (samples.length === 0) return '';
  return samples
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pt.x * scaleX).toFixed(2)} ${(pt.y * scaleY).toFixed(2)}`)
    .join(' ');
}

/**
 * Computes a smooth, natural travel duration (ms) proportional to screen distance.
 */
export function computeJourneyDurationMs(totalLength: number): number {
  return Math.round(Math.max(580, Math.min(1650, 420 + totalLength * 22)));
}

/**
 * Determines whether the player's current area is completed (area guardian defeated or all local POIs & quests done)
 * and identifies the next unlocked area the player should move on to.
 */
export function getNextUnlockedDestinationSuggestion(save: PlayerSaveState): {
  location: WorldLocation;
  reason: string;
  currentAreaCleared: boolean;
} | null {
  const currentLoc = getLocationById(save.currentLocation);
  if (!currentLoc) return null;

  const defeatedIds = save.defeatedNpcIds ?? [];
  const guardianDefeated = currentLoc.duelOpponentId
    ? defeatedIds.includes(currentLoc.duelOpponentId)
    : true;
  const allLocalPoisFound = currentLoc.pois.every((p) => save.discoveredPois.includes(p.id));
  const currentAreaCleared = guardianDefeated || allLocalPoisFound;

  // 1. Next story milestone at another unlocked area
  const milestone = getNextStoryMilestone(save);
  if (
    milestone &&
    milestone.locationId !== save.currentLocation &&
    save.unlockedLocations.includes(milestone.locationId)
  ) {
    const dest = getLocationById(milestone.locationId);
    if (dest) {
      return {
        location: dest,
        reason: guardianDefeated ? `${currentLoc.name} cleared — continue to ${dest.name}` : `Next story stop: ${dest.name}`,
        currentAreaCleared: guardianDefeated,
      };
    }
  }

  // 2. Tracked quest pointing to another unlocked area
  if (save.trackedQuestId) {
    const tracked = QUESTS.find((q) => q.id === save.trackedQuestId);
    if (tracked && getQuestStatus(tracked, save) !== 'completed') {
      const targetLocId = getQuestTargetLocation(tracked, save);
      if (targetLocId !== save.currentLocation && save.unlockedLocations.includes(targetLocId)) {
        const dest = getLocationById(targetLocId);
        if (dest) {
          return {
            location: dest,
            reason: `Tracked quest "${tracked.title}" continues in ${dest.name}`,
            currentAreaCleared,
          };
        }
      }
    }
  }

  // 3. Any other unlocked location whose guardian isn't defeated yet (ordered by storyOrder)
  const ordered = [...EQUESTRIA_LOCATIONS].sort((a, b) => (a.storyOrder ?? 99) - (b.storyOrder ?? 99));
  const nextUncleaned = ordered.find(
    (loc) =>
      loc.id !== save.currentLocation &&
      save.unlockedLocations.includes(loc.id) &&
      loc.duelOpponentId &&
      !defeatedIds.includes(loc.duelOpponentId)
  );
  if (nextUncleaned) {
    return {
      location: nextUncleaned,
      reason: `Unlocked area ready: ${nextUncleaned.name}`,
      currentAreaCleared,
    };
  }

  // 4. Any unlocked location with undiscovered POIs remaining
  const nextUnexplored = ordered.find(
    (loc) =>
      loc.id !== save.currentLocation &&
      save.unlockedLocations.includes(loc.id) &&
      loc.pois.some((p) => !save.discoveredPois.includes(p.id))
  );
  if (nextUnexplored && allLocalPoisFound) {
    return {
      location: nextUnexplored,
      reason: `Explore remaining landmarks in ${nextUnexplored.name}`,
      currentAreaCleared,
    };
  }

  return null;
}
