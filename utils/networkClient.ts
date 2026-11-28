/**
 * Hardened HTTP client helper with:
 * - AbortController timeouts (prevents infinite loading screen hangs)
 * - Optional in-flight GET deduplication (prevents duplicate concurrent bursts)
 * - Automatic slow-request & failure telemetry in stabilityMonitor
 */

import { stabilityMonitor } from './stabilityMonitor.ts';

export interface FetchWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  dedupKey?: string;
  silentTelemetry?: boolean;
}

export interface SafeJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
  timedOut?: boolean;
  networkError?: boolean;
}

const inFlightGets = new Map<string, Promise<SafeJsonResult<unknown>>>();

export async function fetchWithTimeout(
  url: string,
  options: FetchWithTimeoutOptions = {}
): Promise<Response> {
  const { timeoutMs = 10_000, dedupKey: _dedupKey, silentTelemetry = false, ...init } = options;
  const method = (init.method ?? 'GET').toUpperCase();
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
    if (!silentTelemetry && (!resp.ok || elapsed >= 1200)) {
      stabilityMonitor.recordNetwork({
        method,
        endpoint: url,
        status: resp.status,
        durationMs: elapsed,
        ok: resp.ok,
        error: resp.ok ? undefined : `HTTP ${resp.status}`,
      });
    }
    return resp;
  } catch (err) {
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
    const isTimeout = timedOut || (err instanceof Error && err.name === 'AbortError' && !externalSignal?.aborted);
    if (!silentTelemetry) {
      stabilityMonitor.recordNetwork({
        method,
        endpoint: url,
        status: 0,
        durationMs: elapsed,
        ok: false,
        timedOut: isTimeout,
        error: isTimeout ? `Request timed out after ${timeoutMs}ms` : err instanceof Error ? err.message : 'Network error',
      });
    }
    const wrapped = new Error(isTimeout ? 'Request timed out' : err instanceof Error ? err.message : 'Network error') as Error & {
      timedOut?: boolean;
    };
    wrapped.timedOut = isTimeout;
    throw wrapped;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

export async function fetchJsonSafe<T>(
  url: string,
  options: FetchWithTimeoutOptions = {}
): Promise<SafeJsonResult<T>> {
  const method = (options.method ?? 'GET').toUpperCase();
  const dedupKey = method === 'GET' ? options.dedupKey : undefined;

  if (dedupKey) {
    const existing = inFlightGets.get(dedupKey);
    if (existing) {
      return existing as Promise<SafeJsonResult<T>>;
    }
  }

  const run = (async (): Promise<SafeJsonResult<T>> => {
    try {
      const resp = await fetchWithTimeout(url, options);
      const data = (await resp.json().catch(() => null)) as T | null;
      if (!resp.ok) {
        const errField =
          data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
            ? (data as { error: string }).error
            : undefined;
        return {
          ok: false,
          status: resp.status,
          data,
          error: errField || `Server responded with status ${resp.status}.`,
        };
      }
      return {
        ok: true,
        status: resp.status,
        data,
      };
    } catch (err) {
      const timedOut = Boolean((err as { timedOut?: boolean } | null)?.timedOut);
      return {
        ok: false,
        status: 0,
        data: null,
        timedOut,
        networkError: true,
        error: timedOut ? 'Server took too long to respond.' : 'Could not reach server. Working offline.',
      };
    }
  })();

  if (dedupKey) {
    inFlightGets.set(dedupKey, run as Promise<SafeJsonResult<unknown>>);
    void run.finally(() => {
      if (inFlightGets.get(dedupKey) === run) {
        inFlightGets.delete(dedupKey);
      }
    });
  }

  return run;
}
