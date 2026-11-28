/**
 * Centralized, privacy-safe Stability & Diagnostics Monitor for Legends of Equestria.
 * Records application uptime, initialization lifecycle events, sanitized runtime errors,
 * failed/slow network requests, WebSocket connection transitions, and asset load failures.
 *
 * SECURITY: Never stores passwords, auth tokens, cookies, emails, or private account data.
 */

export type ConnectionFailureCategory =
  | 'none'
  | 'temporary_disconnect'
  | 'server_unavailable'
  | 'auth_failed'
  | 'match_expired';

export interface StabilityErrorEntry {
  id: string;
  timestamp: number;
  source: 'error_boundary' | 'window_error' | 'unhandled_rejection' | 'network' | 'multiplayer' | 'engine' | 'storage';
  scope: string;
  message: string;
  stackPreview?: string;
  context?: {
    screen?: string;
    inMatch?: boolean;
    roomCode?: string | null;
    connectionStatus?: string;
    activeEffect?: string | null;
  };
}

export interface StabilityNetworkEntry {
  id: string;
  timestamp: number;
  method: string;
  endpoint: string;
  status: number;
  durationMs: number;
  ok: boolean;
  error?: string;
  timedOut?: boolean;
}

export interface StabilityInitEvent {
  timestamp: number;
  stage: string;
  detail: string;
  durationMs?: number;
}

export interface StabilityAssetFailure {
  timestamp: number;
  url: string;
  cardId?: string;
  cardNumber?: string;
}

export interface StabilitySlowOp {
  timestamp: number;
  label: string;
  durationMs: number;
  detail?: string;
}

export interface StabilityRuntimeContext {
  screen: string;
  inMatch: boolean;
  roomCode: string | null;
  connectionStatus: string;
  connectionFailure: ConnectionFailureCategory;
  activeEffect: string | null;
}

export interface StabilitySnapshot {
  startedAt: number;
  uptimeMs: number;
  initCount: number;
  initEvents: StabilityInitEvent[];
  errors: StabilityErrorEntry[];
  failedRequests: StabilityNetworkEntry[];
  slowOperations: StabilitySlowOp[];
  assetFailures: StabilityAssetFailure[];
  reconnectAttempts: number;
  totalWsDisconnects: number;
  loadingFailures: number;
  context: StabilityRuntimeContext;
  memoryBytes: {
    usedJSHeapSize?: number;
    totalJSHeapSize?: number;
    jsHeapSizeLimit?: number;
  } | null;
}

const MAX_ERRORS = 40;
const MAX_FAILED_REQUESTS = 40;
const MAX_SLOW_OPS = 30;
const MAX_ASSET_FAILURES = 40;
const MAX_INIT_EVENTS = 30;

const SENSITIVE_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]'],
  [/loe_session=[^;\s]+/gi, 'loe_session=[REDACTED]'],
  [/("?(?:password|token|authToken|reconnectToken|cookie|authorization|secret|email)"?\s*[:=]\s*)"[^"]*"/gi, '$1"[REDACTED]"'],
  [/((?:password|token|authToken|reconnectToken|secret)=)[^&\s]+/gi, '$1[REDACTED]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]'],
];

export function sanitizeStabilityText(input: unknown, maxLength = 320): string {
  if (input === null || input === undefined) return '';
  let text = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input);
  for (const [pattern, replacement] of SENSITIVE_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > maxLength) {
    return `${text.slice(0, maxLength - 1)}…`;
  }
  return text;
}

export function sanitizeEndpointPath(url: string): string {
  try {
    const clean = url.split('?')[0] || url;
    return sanitizeStabilityText(clean, 140);
  } catch {
    return '/unknown';
  }
}

class StabilityMonitor {
  private readonly startedAt = Date.now();
  private initCount = 0;
  private initEvents: StabilityInitEvent[] = [];
  private errors: StabilityErrorEntry[] = [];
  private failedRequests: StabilityNetworkEntry[] = [];
  private slowOperations: StabilitySlowOp[] = [];
  private assetFailures: StabilityAssetFailure[] = [];
  private reconnectAttempts = 0;
  private totalWsDisconnects = 0;
  private loadingFailures = 0;
  private listeners = new Set<() => void>();

  private context: StabilityRuntimeContext = {
    screen: 'boot',
    inMatch: false,
    roomCode: null,
    connectionStatus: 'idle',
    connectionFailure: 'none',
    activeEffect: null,
  };

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Never allow diagnostic subscribers to break app flow
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setContext(patch: Partial<StabilityRuntimeContext>): void {
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof StabilityRuntimeContext>) {
      if (this.context[key] !== patch[key]) {
        (this.context as unknown as Record<string, unknown>)[key] = patch[key];
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  public recordInit(stage: string, detail: string, durationMs?: number): void {
    if (stage === 'startup_begin') {
      this.initCount += 1;
    }
    if (stage === 'startup_error' || stage === 'loading_failure') {
      this.loadingFailures += 1;
    }
    this.initEvents = [
      {
        timestamp: Date.now(),
        stage: sanitizeStabilityText(stage, 48),
        detail: sanitizeStabilityText(detail, 200),
        durationMs: typeof durationMs === 'number' ? Math.round(durationMs) : undefined,
      },
      ...this.initEvents,
    ].slice(0, MAX_INIT_EVENTS);
    this.notify();
  }

  public recordError(params: {
    source: StabilityErrorEntry['source'];
    scope: string;
    error: unknown;
    extraContext?: Partial<StabilityErrorEntry['context']>;
  }): StabilityErrorEntry {
    const errObj = params.error instanceof Error ? params.error : null;
    const message = sanitizeStabilityText(errObj ? errObj.message : params.error, 260) || 'Unknown error';
    const stackPreview = errObj?.stack
      ? sanitizeStabilityText(errObj.stack.split('\n').slice(0, 4).join(' | '), 360)
      : undefined;

    const entry: StabilityErrorEntry = {
      id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: params.source,
      scope: sanitizeStabilityText(params.scope, 64),
      message,
      stackPreview,
      context: {
        screen: this.context.screen,
        inMatch: this.context.inMatch,
        roomCode: this.context.roomCode,
        connectionStatus: this.context.connectionStatus,
        activeEffect: this.context.activeEffect,
        ...params.extraContext,
      },
    };

    this.errors = [entry, ...this.errors].slice(0, MAX_ERRORS);
    this.notify();
    return entry;
  }

  public recordNetwork(entry: Omit<StabilityNetworkEntry, 'id' | 'timestamp' | 'endpoint'> & { endpoint: string }): void {
    const cleanEndpoint = sanitizeEndpointPath(entry.endpoint);
    if (!entry.ok) {
      const rec: StabilityNetworkEntry = {
        id: `net-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        method: entry.method.toUpperCase(),
        endpoint: cleanEndpoint,
        status: entry.status,
        durationMs: Math.round(entry.durationMs),
        ok: false,
        error: entry.error ? sanitizeStabilityText(entry.error, 180) : undefined,
        timedOut: entry.timedOut,
      };
      this.failedRequests = [rec, ...this.failedRequests].slice(0, MAX_FAILED_REQUESTS);
      this.notify();
    }
    if (entry.durationMs >= 1200) {
      this.recordSlowOperation(`${entry.method.toUpperCase()} ${cleanEndpoint}`, entry.durationMs, `HTTP ${entry.status}`);
    }
  }

  public recordSlowOperation(label: string, durationMs: number, detail?: string): void {
    this.slowOperations = [
      {
        timestamp: Date.now(),
        label: sanitizeStabilityText(label, 80),
        durationMs: Math.round(durationMs),
        detail: detail ? sanitizeStabilityText(detail, 120) : undefined,
      },
      ...this.slowOperations,
    ].slice(0, MAX_SLOW_OPS);
    this.notify();
  }

  public recordAssetFailure(url: string, cardId?: string, cardNumber?: string): void {
    const cleanUrl = sanitizeStabilityText(url, 180);
    // Avoid duplicating identical consecutive failures
    if (this.assetFailures.some((a) => a.url === cleanUrl)) return;
    this.assetFailures = [
      {
        timestamp: Date.now(),
        url: cleanUrl,
        cardId,
        cardNumber,
      },
      ...this.assetFailures,
    ].slice(0, MAX_ASSET_FAILURES);
    this.notify();
  }

  public recordReconnectAttempt(attemptNumber: number, reason?: string): void {
    this.reconnectAttempts = Math.max(this.reconnectAttempts + 1, attemptNumber);
    this.recordInit('ws_reconnect', `Attempt #${attemptNumber}${reason ? ` (${reason})` : ''}`);
  }

  public recordWsDisconnect(category: ConnectionFailureCategory): void {
    this.totalWsDisconnects += 1;
    this.context.connectionFailure = category;
    this.notify();
  }

  public clearLogs(): void {
    this.errors = [];
    this.failedRequests = [];
    this.slowOperations = [];
    this.assetFailures = [];
    this.notify();
  }

  public resetForTests(): void {
    this.initCount = 0;
    this.initEvents = [];
    this.errors = [];
    this.failedRequests = [];
    this.slowOperations = [];
    this.assetFailures = [];
    this.reconnectAttempts = 0;
    this.totalWsDisconnects = 0;
    this.loadingFailures = 0;
    this.context = {
      screen: 'boot',
      inMatch: false,
      roomCode: null,
      connectionStatus: 'idle',
      connectionFailure: 'none',
      activeEffect: null,
    };
  }

  public getSnapshot(): StabilitySnapshot {
    let memoryBytes: StabilitySnapshot['memoryBytes'] = null;
    if (typeof performance !== 'undefined') {
      const perfMem = (
        performance as Performance & {
          memory?: {
            usedJSHeapSize?: number;
            totalJSHeapSize?: number;
            jsHeapSizeLimit?: number;
          };
        }
      ).memory;
      if (perfMem && typeof perfMem.usedJSHeapSize === 'number') {
        memoryBytes = {
          usedJSHeapSize: perfMem.usedJSHeapSize,
          totalJSHeapSize: perfMem.totalJSHeapSize,
          jsHeapSizeLimit: perfMem.jsHeapSizeLimit,
        };
      }
    }

    return {
      startedAt: this.startedAt,
      uptimeMs: Date.now() - this.startedAt,
      initCount: this.initCount,
      initEvents: [...this.initEvents],
      errors: [...this.errors],
      failedRequests: [...this.failedRequests],
      slowOperations: [...this.slowOperations],
      assetFailures: [...this.assetFailures],
      reconnectAttempts: this.reconnectAttempts,
      totalWsDisconnects: this.totalWsDisconnects,
      loadingFailures: this.loadingFailures,
      context: { ...this.context },
      memoryBytes,
    };
  }
}

export const stabilityMonitor = new StabilityMonitor();

let globalHandlersInstalled = false;

export function installGlobalStabilityHandlers(): void {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : 'Script error');
    // Ignore benign Vite HMR WebSocket or ResizeObserver browser noise
    if (/ResizeObserver loop|WebSocket/i.test(msg)) return;
    stabilityMonitor.recordError({
      source: 'window_error',
      scope: 'global',
      error: event.error ?? msg,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason ?? '');
    if (/AbortError|WebSocket/i.test(msg)) return;
    stabilityMonitor.recordError({
      source: 'unhandled_rejection',
      scope: 'promise',
      error: reason ?? 'Unhandled promise rejection',
    });
  });
}
