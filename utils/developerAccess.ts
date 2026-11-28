const DEV_TOOLS_STORAGE_KEY = 'legends_of_equestria_dev_tools_v1';

/**
 * Developer-only access helper.
 * Ordinary players on public browsers do NOT see developer tools unless explicitly activated
 * via URL (?dev=artwork or #/dev/artwork-importer), desktop shortcut (Ctrl+Shift+D),
 * or secret multi-tap on the version label inside Profile & Settings (convenient for Android testing).
 */
export function checkInitialDeveloperToolsState(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const searchParams = new URLSearchParams(window.location.search);
    const devParam = searchParams.get('dev');
    const hash = window.location.hash || '';

    if (devParam === '0' || devParam === 'off') {
      window.localStorage?.removeItem(DEV_TOOLS_STORAGE_KEY);
      return false;
    }

    if (
      devParam === '1' ||
      devParam === 'true' ||
      devParam === 'centre' ||
      devParam === 'center' ||
      devParam === 'artwork' ||
      devParam === 'effects' ||
      devParam === 'stability' ||
      hash.includes('/dev/centre') ||
      hash.includes('/dev/artwork-importer') ||
      hash.includes('/dev/effect-lab') ||
      hash.includes('/dev/stability') ||
      hash.includes('dev=centre') ||
      hash.includes('dev=artwork') ||
      hash.includes('dev=effects') ||
      hash.includes('dev=stability')
    ) {
      window.localStorage?.setItem(DEV_TOOLS_STORAGE_KEY, 'enabled');
      return true;
    }

    return window.localStorage?.getItem(DEV_TOOLS_STORAGE_KEY) === 'enabled';
  } catch {
    return false;
  }
}

export function isDeveloperCentreRouteRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const devParam = searchParams.get('dev');
    const hash = window.location.hash || '';
    return devParam === 'centre' || devParam === 'center' || hash.includes('/dev/centre') || hash.includes('dev=centre');
  } catch {
    return false;
  }
}

export function isDeveloperArtworkRouteRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const devParam = searchParams.get('dev');
    const hash = window.location.hash || '';
    return devParam === 'artwork' || hash.includes('/dev/artwork-importer');
  } catch {
    return false;
  }
}

export function isDeveloperEffectLabRouteRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const devParam = searchParams.get('dev');
    const hash = window.location.hash || '';
    return devParam === 'effects' || hash.includes('/dev/effect-lab');
  } catch {
    return false;
  }
}

export function isDeveloperStabilityRouteRequested(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const devParam = searchParams.get('dev');
    const hash = window.location.hash || '';
    return devParam === 'stability' || hash.includes('/dev/stability');
  } catch {
    return false;
  }
}

export function setDeveloperToolsEnabled(enabled: boolean): boolean {
  if (typeof window === 'undefined') return enabled;
  try {
    if (enabled) {
      window.localStorage?.setItem(DEV_TOOLS_STORAGE_KEY, 'enabled');
    } else {
      window.localStorage?.removeItem(DEV_TOOLS_STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
  return enabled;
}
