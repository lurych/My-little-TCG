import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { appendDevAuditLog } from './devCentreStore.ts';
import type {
  PreservationDataBackupRecord,
  PreservationDataBackupScope,
  ProjectChangeLogEntry,
  ProjectCheckpointKind,
  ProjectCheckpointRecord,
  ProjectCheckpointVerification,
  ProjectFileDiffEntry,
  ProjectInventorySummary,
  ProjectPreservationStatus,
  ProjectRestorePreview,
  ProjectVersionComparison,
} from '../types/devCentre.ts';

export interface PreservationPathsOverride {
  projectRoot?: string;
  dataRoot?: string;
}

interface ManifestFileEntry {
  sha256: string;
  byteSize: number;
}

interface StoredCheckpointManifest {
  version: 2;
  id: string;
  versionNumber: number;
  label: string;
  kind: ProjectCheckpointKind;
  createdAt: number;
  createdBy: string;
  manifestSha256: string;
  files: Record<string, ManifestFileEntry>;
}

const SAVE_SCHEMA_VERSION = 5;
const MAX_CHECKPOINTS = 100;
const MAX_CHANGELOG_ENTRIES = 500;
const MAX_DATA_BACKUPS = 60;

const TRACKED_ROOT_DIRS = ['src', 'public', 'docs', 'scripts'] as const;
const TRACKED_ROOT_FILES = new Set<string>([
  '.gitignore',
  '.env.example',
  'bun.lock',
  'index.html',
  'metadata.json',
  'package.json',
  'server.ts',
  'tsconfig.json',
  'vite.config.ts',
]);

const FORBIDDEN_TOP_SEGMENTS = new Set<string>([
  '.data',
  '.git',
  '.aistudio',
  'node_modules',
  'dist',
  'dev-dist',
  'build',
  'coverage',
]);

let pathsOverride: PreservationPathsOverride | null = null;

export function setPreservationPathsForTests(override: PreservationPathsOverride | null): void {
  pathsOverride = override;
}

function getProjectRoot(): string {
  return path.resolve(pathsOverride?.projectRoot ?? process.cwd());
}

function getDataRoot(): string {
  if (pathsOverride?.dataRoot) {
    const resolved = path.resolve(pathsOverride.dataRoot);
    if (!fs.existsSync(resolved)) fs.mkdirSync(resolved, { recursive: true });
    return resolved;
  }
  const configured = process.env.LOE_DATA_DIR ?? '.data';
  const resolved = path.resolve(getProjectRoot(), configured);
  if (!fs.existsSync(resolved)) fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

function getPreservationDir(): string {
  const dir = path.join(getDataRoot(), 'preservation');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getCheckpointsDir(): string {
  const dir = path.join(getPreservationDir(), 'checkpoints');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getObjectsDir(): string {
  const dir = path.join(getPreservationDir(), 'objects');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getDataBackupsDir(): string {
  const dir = path.join(getPreservationDir(), 'data-backups');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getCheckpointIndexPath(): string {
  return path.join(getCheckpointsDir(), 'index.json');
}

function getChangeLogPath(): string {
  return path.join(getPreservationDir(), 'changelog.json');
}

function getDataBackupsIndexPath(): string {
  return path.join(getDataBackupsDir(), 'index.json');
}

function sanitizeText(raw: unknown, maxLen = 240): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/(bearer\s+)[a-zA-Z0-9._~+/=-]+/gi, '$1[REDACTED]')
    .replace(/(passcode|password|token|secret)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .trim()
    .slice(0, maxLen);
}

function sanitizeStringArray(raw: unknown, maxItems = 60, maxLen = 180): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const clean = sanitizeText(item, maxLen);
    if (clean && !out.includes(clean)) {
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function isSafeId(id: string): boolean {
  return /^[a-zA-Z0-9._-]{3,100}$/.test(id);
}

function safeResolveInDir(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName || !/^[a-zA-Z0-9._-]{3,140}$/.test(cleanName)) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, cleanName);
  if (!target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function safeResolveRelPathInRoot(projectRoot: string, relPosixPath: string): string | null {
  if (!relPosixPath || relPosixPath.includes('\0') || relPosixPath.startsWith('/')) {
    return null;
  }
  const normalized = path.posix.normalize(relPosixPath.replace(/\\/g, '/'));
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    return null;
  }
  const topSegment = normalized.split('/')[0];
  if (FORBIDDEN_TOP_SEGMENTS.has(topSegment)) {
    return null;
  }
  if (topSegment.startsWith('.env') && topSegment !== '.env.example') {
    return null;
  }
  // Enforce allowlist: either under a tracked root directory or an allowed root file
  const isRootFile = !normalized.includes('/');
  if (isRootFile) {
    const allowed = TRACKED_ROOT_FILES.has(normalized) || normalized.endsWith('.md');
    if (!allowed) return null;
  } else {
    if (!(TRACKED_ROOT_DIRS as readonly string[]).includes(topSegment)) {
      return null;
    }
  }
  const resolvedRoot = path.resolve(projectRoot);
  const full = path.resolve(resolvedRoot, normalized);
  if (!full.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return full;
}

function writeBufferAtomic(filePath: string, content: Buffer | string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, filePath);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function sha256Buffer(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function classifyFileSystem(relPath: string): string {
  const p = relPath.replace(/\\/g, '/');
  if (p === 'PROJECT_DEVELOPMENT_RULEBOOK.md' || p.includes('projectPreservation') || p.includes('DevProjectPreservation') || p.includes('preservationCli')) {
    return 'Project Preservation & Version Control';
  }
  if (p.startsWith('src/tests/')) return 'Regression Test Suite';
  if (p.startsWith('src/engine/laneSystem')) return 'Battlefield Lane System';
  if (p.startsWith('src/engine/')) return 'TCG Rules & Effect Engine';
  if (p.startsWith('src/data/cards/') || p.includes('cardArtwork') || p.includes('Artwork')) return 'Card Database & Artwork Sync';
  if (p.startsWith('src/data/cosmetics/') || p.includes('Playmat') || p.includes('playmat') || p.includes('Cosmetic')) {
    return 'Playmats, Cosmetics & Sleeves';
  }
  if (p.startsWith('src/data/locations/') || p.startsWith('src/data/campaign/') || p.startsWith('src/data/characters/') || p.includes('WorldExplore') || p.includes('QuestsCampaign')) {
    return 'World Map, Storyline, Quests & NPCs';
  }
  if (p.startsWith('src/server/cmsStore') || p.includes('cmsRuntime') || p.includes('DevPublish') || p.includes('DevAsset')) {
    return 'Developer CMS & IMPORT TO GAME';
  }
  if (p.startsWith('src/server/accountStore') || p.startsWith('src/storage/') || p.startsWith('src/auth/')) {
    return 'Player Accounts & Save Persistence';
  }
  if (p.startsWith('src/multiplayer/') || p.startsWith('src/social/') || p.startsWith('src/chat/') || p === 'server.ts') {
    return 'Multiplayer Server & Social Systems';
  }
  if (p.startsWith('src/components/dev/') || p.startsWith('src/dev/') || p.includes('DeveloperCentre') || p.startsWith('src/server/devCentreStore')) {
    return 'Developer Control Centre';
  }
  if (p.startsWith('src/screens/') || p.startsWith('src/components/')) return 'Game UI & Screens';
  if (p.startsWith('public/assets/') || p.startsWith('src/assets/')) return 'Static Game Assets';
  if (p.startsWith('docs/') || p.endsWith('.md')) return 'Project Documentation';
  return 'Core Configuration & Build';
}

// ---------------------------------------------------------------------------
// 1. Safe Git Wrapper (Zero Shell Execution — execFileSync Only)
// ---------------------------------------------------------------------------

function runGit(projectRoot: string, args: string[]): { ok: true; stdout: string } | { ok: false; error: string } {
  try {
    const resolvedRoot = path.resolve(projectRoot);
    const stdout = execFileSync('git', ['-c', `safe.directory=${resolvedRoot}`, ...args], {
      cwd: resolvedRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

export function getGitHealth(projectRoot = getProjectRoot()): {
  gitAvailable: boolean;
  gitInitialized: boolean;
  gitBranch: string | null;
  gitHeadCommit: string | null;
  gitDirtyFileCount: number;
} {
  const ver = runGit(projectRoot, ['--version']);
  if (!ver.ok) {
    return { gitAvailable: false, gitInitialized: false, gitBranch: null, gitHeadCommit: null, gitDirtyFileCount: 0 };
  }
  const inside = runGit(projectRoot, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.stdout !== 'true') {
    return { gitAvailable: true, gitInitialized: false, gitBranch: null, gitHeadCommit: null, gitDirtyFileCount: 0 };
  }
  const branchRes = runGit(projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const headRes = runGit(projectRoot, ['rev-parse', 'HEAD']);
  const statusRes = runGit(projectRoot, ['status', '--porcelain']);
  const dirtyLines = statusRes.ok && statusRes.stdout ? statusRes.stdout.split('\n').filter(Boolean) : [];
  return {
    gitAvailable: true,
    gitInitialized: true,
    gitBranch: branchRes.ok ? branchRes.stdout : null,
    gitHeadCommit: headRes.ok ? headRes.stdout : null,
    gitDirtyFileCount: dirtyLines.length,
  };
}

export function ensureGitRepositoryInitialized(projectRoot = getProjectRoot()): {
  gitAvailable: boolean;
  gitInitialized: boolean;
  newlyInitialized: boolean;
} {
  const health = getGitHealth(projectRoot);
  if (!health.gitAvailable) {
    return { gitAvailable: false, gitInitialized: false, newlyInitialized: false };
  }
  if (health.gitInitialized) {
    return { gitAvailable: true, gitInitialized: true, newlyInitialized: false };
  }
  const initRes = runGit(projectRoot, ['init']);
  if (!initRes.ok) {
    return { gitAvailable: true, gitInitialized: false, newlyInitialized: false };
  }
  // Configure local repo author identity so commits never fail in container environments
  runGit(projectRoot, ['config', 'user.name', 'Legends of Equestria Preservation']);
  runGit(projectRoot, ['config', 'user.email', 'preservation@legendsofequestria.local']);
  return { gitAvailable: true, gitInitialized: true, newlyInitialized: true };
}

function commitAndTagInGit(
  projectRoot: string,
  checkpointId: string,
  message: string,
  trackedRelPaths: string[]
): { gitAvailable: boolean; gitCommitHash: string | null; gitTag: string | null; gitBranch: string | null } {
  const init = ensureGitRepositoryInitialized(projectRoot);
  if (!init.gitAvailable || !init.gitInitialized) {
    return { gitAvailable: init.gitAvailable, gitCommitHash: null, gitTag: null, gitBranch: null };
  }

  // Ensure local repo identity exists
  const nameCheck = runGit(projectRoot, ['config', 'user.name']);
  if (!nameCheck.ok || !nameCheck.stdout) {
    runGit(projectRoot, ['config', 'user.name', 'Legends of Equestria Preservation']);
  }
  const emailCheck = runGit(projectRoot, ['config', 'user.email']);
  if (!emailCheck.ok || !emailCheck.stdout) {
    runGit(projectRoot, ['config', 'user.email', 'preservation@legendsofequestria.local']);
  }

  // Stage ONLY allowlisted tracked paths (and deletions of previously tracked paths) — never .data/ or .env*
  const batchSize = 80;
  for (let i = 0; i < trackedRelPaths.length; i += batchSize) {
    const batch = trackedRelPaths.slice(i, i + batchSize);
    if (batch.length > 0) {
      runGit(projectRoot, ['add', '--', ...batch]);
    }
  }
  // Stage deletions of already-tracked files within allowlisted dirs
  runGit(projectRoot, ['add', '-u', '--', 'src', 'public', 'docs', 'scripts']);

  const diffCached = runGit(projectRoot, ['diff', '--cached', '--quiet']);
  const headCheck = runGit(projectRoot, ['rev-parse', '--verify', 'HEAD']);
  if (!headCheck.ok || !diffCached.ok) {
    runGit(projectRoot, ['commit', '-m', sanitizeText(message, 200), '--allow-empty']);
  }

  const headAfter = runGit(projectRoot, ['rev-parse', 'HEAD']);
  const branchAfter = runGit(projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD']);
  let tagName: string | null = null;
  if (headAfter.ok && headAfter.stdout && isSafeId(checkpointId)) {
    const candidateTag = `checkpoint/${checkpointId}`;
    const tagRes = runGit(projectRoot, ['tag', '-f', candidateTag, headAfter.stdout]);
    if (tagRes.ok) tagName = candidateTag;
  }

  return {
    gitAvailable: true,
    gitCommitHash: headAfter.ok ? headAfter.stdout : null,
    gitTag: tagName,
    gitBranch: branchAfter.ok ? branchAfter.stdout : null,
  };
}

// ---------------------------------------------------------------------------
// 2. Tracked Project File Scanner & Content-Addressed Object Store
// ---------------------------------------------------------------------------

function walkTrackedDirectory(projectRoot: string, dirRelPosix: string, out: string[]): void {
  const absDir = path.resolve(projectRoot, dirRelPosix);
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.gitignore' && entry.name !== '.env.example') {
      continue;
    }
    const childRel = `${dirRelPosix}/${entry.name}`;
    const resolved = safeResolveRelPathInRoot(projectRoot, childRel);
    if (!resolved) continue;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      walkTrackedDirectory(projectRoot, childRel, out);
    } else if (entry.isFile()) {
      out.push(childRel);
    }
  }
}

export function scanTrackedProjectFiles(projectRoot = getProjectRoot()): {
  files: Record<string, ManifestFileEntry>;
  sortedPaths: string[];
  totalBytes: number;
  manifestSha256: string;
} {
  const relPaths: string[] = [];

  // Root-level allowlisted files & root markdown docs
  if (fs.existsSync(projectRoot)) {
    for (const entry of fs.readdirSync(projectRoot, { withFileTypes: true })) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue;
      if (TRACKED_ROOT_FILES.has(entry.name) || entry.name.endsWith('.md')) {
        const resolved = safeResolveRelPathInRoot(projectRoot, entry.name);
        if (resolved) relPaths.push(entry.name);
      }
    }
  }

  for (const dir of TRACKED_ROOT_DIRS) {
    walkTrackedDirectory(projectRoot, dir, relPaths);
  }

  relPaths.sort();
  const files: Record<string, ManifestFileEntry> = {};
  let totalBytes = 0;

  for (const rel of relPaths) {
    const abs = safeResolveRelPathInRoot(projectRoot, rel);
    if (!abs || !fs.existsSync(abs)) continue;
    const buf = fs.readFileSync(abs);
    files[rel] = {
      sha256: sha256Buffer(buf),
      byteSize: buf.length,
    };
    totalBytes += buf.length;
  }

  const manifestSha256 = sha256Buffer(
    JSON.stringify(relPaths.map((p) => [p, files[p].sha256, files[p].byteSize]))
  );

  return { files, sortedPaths: relPaths, totalBytes, manifestSha256 };
}

function storeObjectBlob(sha256: string, rawBytes: Buffer): void {
  const fileName = `${sha256}.gz`;
  const target = safeResolveInDir(getObjectsDir(), fileName);
  if (!target) throw new Error('Invalid object hash path.');
  if (fs.existsSync(target)) return; // Already stored and content-addressed
  const gz = zlib.gzipSync(rawBytes, { level: 6 });
  writeBufferAtomic(target, gz);
}

function readObjectBlob(sha256: string): Buffer | null {
  const fileName = `${sha256}.gz`;
  const target = safeResolveInDir(getObjectsDir(), fileName);
  if (!target || !fs.existsSync(target)) return null;
  try {
    const gz = fs.readFileSync(target);
    const raw = zlib.gunzipSync(gz);
    if (sha256Buffer(raw) !== sha256) return null;
    return raw;
  } catch {
    return null;
  }
}

function readCheckpointManifest(record: ProjectCheckpointRecord): StoredCheckpointManifest | null {
  const archivePath = safeResolveInDir(getCheckpointsDir(), record.archiveFileName);
  if (!archivePath || !fs.existsSync(archivePath)) return null;
  try {
    const gz = fs.readFileSync(archivePath);
    const parsed = JSON.parse(zlib.gunzipSync(gz).toString('utf8')) as StoredCheckpointManifest;
    if (!parsed || typeof parsed.files !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 3. Checkpoints: Create, List, Verify, Compare, Export & Safe Restore
// ---------------------------------------------------------------------------

export function listProjectCheckpoints(): ProjectCheckpointRecord[] {
  return readJsonFile<ProjectCheckpointRecord[]>(getCheckpointIndexPath(), []);
}

export function createProjectCheckpoint(options: {
  label: string;
  kind?: ProjectCheckpointKind;
  actor?: string;
  plannedSystems?: string[];
  plannedFiles?: string[];
  skipGitCommit?: boolean;
}): ProjectCheckpointRecord {
  const projectRoot = getProjectRoot();
  const existing = listProjectCheckpoints();
  const nextVersion = existing.reduce((max, c) => Math.max(max, c.versionNumber), 0) + 1;
  const now = Date.now();
  const kind: ProjectCheckpointKind = options.kind ?? 'manual';
  const id = `chk-v${String(nextVersion).padStart(3, '0')}-${now}-${crypto.randomBytes(3).toString('hex')}`;
  const cleanLabel = sanitizeText(options.label || `Checkpoint v${nextVersion}`, 180) || `Checkpoint v${nextVersion}`;
  const cleanActor = sanitizeText(options.actor || 'Developer', 48) || 'Developer';
  const plannedSystems = sanitizeStringArray(options.plannedSystems, 24, 80);
  const plannedFiles = sanitizeStringArray(options.plannedFiles, 80, 180);

  // Scan all tracked project files & write deduplicated content-addressed blobs
  const scan = scanTrackedProjectFiles(projectRoot);
  for (const rel of scan.sortedPaths) {
    const abs = safeResolveRelPathInRoot(projectRoot, rel);
    if (!abs) continue;
    const raw = fs.readFileSync(abs);
    storeObjectBlob(scan.files[rel].sha256, raw);
  }

  // Write compressed manifest snapshot
  const archiveFileName = `${id}.manifest.json.gz`;
  const archivePath = safeResolveInDir(getCheckpointsDir(), archiveFileName);
  if (!archivePath) throw new Error('Failed to resolve safe checkpoint archive path.');

  const manifestObj: StoredCheckpointManifest = {
    version: 2,
    id,
    versionNumber: nextVersion,
    label: cleanLabel,
    kind,
    createdAt: now,
    createdBy: cleanActor,
    manifestSha256: scan.manifestSha256,
    files: scan.files,
  };
  const archiveGz = zlib.gzipSync(Buffer.from(JSON.stringify(manifestObj), 'utf8'), { level: 6 });
  const archiveSha256 = sha256Buffer(archiveGz);
  writeBufferAtomic(archivePath, archiveGz);

  // Record Git commit & checkpoint tag when available
  const gitRes = options.skipGitCommit
    ? {
        gitAvailable: getGitHealth(projectRoot).gitAvailable,
        gitCommitHash: getGitHealth(projectRoot).gitHeadCommit,
        gitTag: null,
        gitBranch: getGitHealth(projectRoot).gitBranch,
      }
    : commitAndTagInGit(
        projectRoot,
        id,
        `[${kind}] v${nextVersion}: ${cleanLabel}`,
        scan.sortedPaths
      );

  const record: ProjectCheckpointRecord = {
    id,
    versionNumber: nextVersion,
    label: cleanLabel,
    kind,
    createdAt: now,
    createdBy: cleanActor,
    gitAvailable: gitRes.gitAvailable,
    gitCommitHash: gitRes.gitCommitHash,
    gitTag: gitRes.gitTag,
    gitBranch: gitRes.gitBranch,
    plannedSystems,
    plannedFiles,
    fileCount: scan.sortedPaths.length,
    totalBytes: scan.totalBytes,
    manifestSha256: scan.manifestSha256,
    archiveSha256,
    archiveFileName,
    archiveByteSize: archiveGz.length,
    dataProtectionSummary: {
      accountsProtected: true,
      cmsAssetsProtected: true,
      publishedContentProtected: true,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
    },
  };

  const nextIndex = [record, ...existing].slice(0, MAX_CHECKPOINTS);
  writeBufferAtomic(getCheckpointIndexPath(), JSON.stringify(nextIndex, null, 2));

  if (!pathsOverride) {
    try {
      appendDevAuditLog({
        actor: cleanActor,
        action: 'PROJECT_CHECKPOINT_CREATED',
        category: 'backup',
        safetyLevel: 'live-change',
        targetId: id,
        summary: `Created ${kind} checkpoint v${nextVersion} (${cleanLabel}) covering ${record.fileCount} files.`,
        success: true,
      });
    } catch {
      // Do not fail checkpoint creation if audit log is unavailable in isolated CLI run
    }
  }

  return record;
}

export function verifyCheckpointIntegrity(checkpointId: string): ProjectCheckpointVerification {
  const checkedAt = Date.now();
  const issues: string[] = [];
  if (!isSafeId(checkpointId)) {
    return {
      checkpointId,
      ok: false,
      archiveExists: false,
      archiveHashMatches: false,
      manifestHashMatches: false,
      fileCountMatches: false,
      gitCommitValid: null,
      checkedAt,
      issues: ['Invalid checkpoint identifier format.'],
    };
  }
  const index = listProjectCheckpoints();
  const record = index.find((c) => c.id === checkpointId);
  if (!record) {
    return {
      checkpointId,
      ok: false,
      archiveExists: false,
      archiveHashMatches: false,
      manifestHashMatches: false,
      fileCountMatches: false,
      gitCommitValid: null,
      checkedAt,
      issues: ['Checkpoint record not found in index.'],
    };
  }

  const archivePath = safeResolveInDir(getCheckpointsDir(), record.archiveFileName);
  const archiveExists = Boolean(archivePath && fs.existsSync(archivePath));
  if (!archiveExists || !archivePath) {
    return {
      checkpointId,
      ok: false,
      archiveExists: false,
      archiveHashMatches: false,
      manifestHashMatches: false,
      fileCountMatches: false,
      gitCommitValid: null,
      checkedAt,
      issues: ['Checkpoint manifest archive file is missing on disk.'],
    };
  }

  const gzBytes = fs.readFileSync(archivePath);
  const actualArchiveHash = sha256Buffer(gzBytes);
  const archiveHashMatches = actualArchiveHash === record.archiveSha256;
  if (!archiveHashMatches) {
    issues.push('Checkpoint archive SHA-256 mismatch — file may have been altered or corrupted.');
  }

  let manifestHashMatches = false;
  let fileCountMatches = false;
  let missingBlobs = 0;

  try {
    const parsed = JSON.parse(zlib.gunzipSync(gzBytes).toString('utf8')) as StoredCheckpointManifest;
    const sortedPaths = Object.keys(parsed.files ?? {}).sort();
    fileCountMatches = sortedPaths.length === record.fileCount;
    if (!fileCountMatches) {
      issues.push(`File count mismatch: expected ${record.fileCount}, found ${sortedPaths.length}.`);
    }
    const recomputedManifestHash = sha256Buffer(
      JSON.stringify(sortedPaths.map((p) => [p, parsed.files[p].sha256, parsed.files[p].byteSize]))
    );
    manifestHashMatches = recomputedManifestHash === record.manifestSha256;
    if (!manifestHashMatches) {
      issues.push('Manifest SHA-256 digest mismatch.');
    }

    // Verify deduplicated content-addressed blobs exist and pass SHA-256
    const checkedHashes = new Set<string>();
    for (const rel of sortedPaths) {
      const h = parsed.files[rel].sha256;
      if (checkedHashes.has(h)) continue;
      checkedHashes.add(h);
      const blob = readObjectBlob(h);
      if (!blob) {
        missingBlobs += 1;
        if (missingBlobs <= 5) {
          issues.push(`Missing or corrupted snapshot blob for ${rel} (${h.slice(0, 12)}).`);
        }
      }
    }
    if (missingBlobs > 5) {
      issues.push(`Total missing/corrupted blobs: ${missingBlobs}.`);
    }
  } catch {
    issues.push('Failed to decompress or parse checkpoint manifest archive.');
  }

  let gitCommitValid: boolean | null = null;
  if (record.gitCommitHash && /^[0-9a-f]{7,40}$/i.test(record.gitCommitHash)) {
    const health = getGitHealth(getProjectRoot());
    if (health.gitAvailable && health.gitInitialized) {
      const res = runGit(getProjectRoot(), ['cat-file', '-t', record.gitCommitHash]);
      gitCommitValid = res.ok && res.stdout === 'commit';
      if (!gitCommitValid) {
        issues.push(`Git commit ${record.gitCommitHash.slice(0, 10)} is not present in local .git store (snapshot archive remains authoritative).`);
      }
    }
  }

  const ok = archiveExists && archiveHashMatches && manifestHashMatches && fileCountMatches && missingBlobs === 0;
  return {
    checkpointId,
    ok,
    archiveExists,
    archiveHashMatches,
    manifestHashMatches,
    fileCountMatches,
    gitCommitValid,
    checkedAt,
    issues,
  };
}

function loadManifestForRef(
  refId: string
): { ok: true; label: string; files: Record<string, ManifestFileEntry> } | { ok: false; error: string } {
  if (refId === 'WORKING_TREE') {
    const scan = scanTrackedProjectFiles(getProjectRoot());
    return { ok: true, label: 'Current Working Tree', files: scan.files };
  }
  if (!isSafeId(refId)) {
    return { ok: false, error: 'Invalid checkpoint reference.' };
  }
  const record = listProjectCheckpoints().find((c) => c.id === refId);
  if (!record) return { ok: false, error: `Checkpoint "${refId}" not found.` };
  const manifest = readCheckpointManifest(record);
  if (!manifest) return { ok: false, error: `Checkpoint manifest for "${refId}" could not be read.` };
  return { ok: true, label: `v${record.versionNumber} · ${record.label}`, files: manifest.files };
}

export function compareProjectVersions(
  fromId: string,
  toId: string
): { ok: true; comparison: ProjectVersionComparison } | { ok: false; status: number; error: string } {
  const left = loadManifestForRef(fromId);
  if (!left.ok) return { ok: false, status: 404, error: left.error };
  const right = loadManifestForRef(toId);
  if (!right.ok) return { ok: false, status: 404, error: right.error };

  const allPaths = Array.from(new Set([...Object.keys(left.files), ...Object.keys(right.files)])).sort();
  const diffs: ProjectFileDiffEntry[] = [];
  const systemsSet = new Set<string>();
  let addedCount = 0;
  let modifiedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  for (const rel of allPaths) {
    const a = left.files[rel];
    const b = right.files[rel];
    if (!a && b) {
      addedCount += 1;
      const system = classifyFileSystem(rel);
      systemsSet.add(system);
      diffs.push({
        path: rel,
        status: 'added',
        system,
        afterBytes: b.byteSize,
        afterSha256: b.sha256,
      });
    } else if (a && !b) {
      removedCount += 1;
      const system = classifyFileSystem(rel);
      systemsSet.add(system);
      diffs.push({
        path: rel,
        status: 'removed',
        system,
        beforeBytes: a.byteSize,
        beforeSha256: a.sha256,
      });
    } else if (a && b && a.sha256 !== b.sha256) {
      modifiedCount += 1;
      const system = classifyFileSystem(rel);
      systemsSet.add(system);
      diffs.push({
        path: rel,
        status: 'modified',
        system,
        beforeBytes: a.byteSize,
        afterBytes: b.byteSize,
        beforeSha256: a.sha256,
        afterSha256: b.sha256,
      });
    } else {
      unchangedCount += 1;
    }
  }

  return {
    ok: true,
    comparison: {
      fromId,
      fromLabel: left.label,
      toId,
      toLabel: right.label,
      comparedAt: Date.now(),
      addedCount,
      modifiedCount,
      removedCount,
      unchangedCount,
      affectedSystems: Array.from(systemsSet).sort(),
      files: diffs,
    },
  };
}

export function previewProjectRestore(
  checkpointId: string
): { ok: true; preview: ProjectRestorePreview } | { ok: false; status: number; error: string } {
  if (!isSafeId(checkpointId)) {
    return { ok: false, status: 400, error: 'Invalid checkpoint identifier.' };
  }
  const record = listProjectCheckpoints().find((c) => c.id === checkpointId);
  if (!record) {
    return { ok: false, status: 404, error: 'Checkpoint not found.' };
  }

  const verification = verifyCheckpointIntegrity(checkpointId);
  if (!verification.ok) {
    return {
      ok: true,
      preview: {
        checkpoint: record,
        verification,
        filesToRestore: [],
        filesToRemove: [],
        affectedSystems: [],
        protectedLiveResources: [
          'Player accounts, profiles, decks, collections, cosmetics, equipped playmats & story progress (.data/accounts.json) — UNTOUCHED',
          'Published global CMS content & version history (.data/cms/published.json, .data/cms/versions/) — UNTOUCHED',
          'Uploaded shared card artwork & cosmetic image files (.data/cms/assets/) — UNTOUCHED',
          'Server environment secrets (.env*) & Developer Auth credentials — UNTOUCHED',
        ],
        warnings: [
          'Restore blocked: checkpoint failed SHA-256 integrity verification.',
          ...verification.issues,
        ],
        canRestore: false,
      },
    };
  }
  const diffRes = compareProjectVersions('WORKING_TREE', checkpointId);
  if (!diffRes.ok) return diffRes;

  // Relative to WORKING_TREE -> target checkpoint:
  // 'added' = existed in target checkpoint, missing now -> will be restored
  // 'modified' = differs now -> will be restored to checkpoint version
  // 'removed' = added after checkpoint -> will be removed from source tree (protected rulebook kept)
  const filesToRestore = diffRes.comparison.files.filter((f) => f.status === 'added' || f.status === 'modified');
  const filesToRemove = diffRes.comparison.files.filter(
    (f) => f.status === 'removed' && f.path !== 'PROJECT_DEVELOPMENT_RULEBOOK.md'
  );

  const warnings: string[] = [];
  if (!verification.ok) {
    warnings.push(...verification.issues);
  }
  if (filesToRestore.length === 0 && filesToRemove.length === 0) {
    warnings.push('Current working tree already matches this checkpoint identically.');
  } else {
    warnings.push(
      'An automatic safety-pre-restore checkpoint of your current working tree will be saved BEFORE any file is modified.'
    );
  }

  return {
    ok: true,
    preview: {
      checkpoint: record,
      verification,
      filesToRestore,
      filesToRemove,
      affectedSystems: diffRes.comparison.affectedSystems,
      protectedLiveResources: [
        'Player accounts, profiles, decks, collections, cosmetics, equipped playmats & story progress (.data/accounts.json) — UNTOUCHED',
        'Published global CMS content & version history (.data/cms/published.json, .data/cms/versions/) — UNTOUCHED',
        'Uploaded shared card artwork & cosmetic image files (.data/cms/assets/) — UNTOUCHED',
        'Server environment secrets (.env*) & Developer Auth credentials — UNTOUCHED',
      ],
      warnings,
      canRestore: verification.ok,
    },
  };
}

export function restoreProjectSourceCode(
  checkpointId: string,
  actor: string,
  confirmPhrase: string
):
  | {
      ok: true;
      restoredCheckpoint: ProjectCheckpointRecord;
      safetyCheckpoint: ProjectCheckpointRecord;
      restoredFileCount: number;
      removedFileCount: number;
      gitCommitHash: string | null;
    }
  | { ok: false; status: number; error: string } {
  if (String(confirmPhrase || '').trim().toUpperCase() !== 'RESTORE SOURCE CODE') {
    return {
      ok: false,
      status: 400,
      error: 'Explicit confirmation phrase "RESTORE SOURCE CODE" is required before restoring application source code.',
    };
  }

  const previewRes = previewProjectRestore(checkpointId);
  if (!previewRes.ok) return previewRes;
  if (!previewRes.preview.verification.ok) {
    return {
      ok: false,
      status: 409,
      error: `Checkpoint failed SHA-256 integrity verification: ${previewRes.preview.verification.issues.join('; ')}`,
    };
  }

  const targetRecord = previewRes.preview.checkpoint;
  const manifest = readCheckpointManifest(targetRecord);
  if (!manifest) {
    return { ok: false, status: 500, error: 'Failed to load verified checkpoint manifest.' };
  }

  const projectRoot = getProjectRoot();
  const cleanActor = sanitizeText(actor || 'Developer', 48) || 'Developer';

  // 1. Always capture a safety-pre-restore checkpoint first so the restore itself is 100% reversible
  const safetyCheckpoint = createProjectCheckpoint({
    label: `Safety snapshot before restoring v${targetRecord.versionNumber} (${targetRecord.id})`,
    kind: 'safety-pre-restore',
    actor: cleanActor,
    plannedSystems: previewRes.preview.affectedSystems,
  });

  // 2. Restore files from verified content-addressed object store (strict allowlist + path confinement)
  let restoredFileCount = 0;
  for (const fileDiff of previewRes.preview.filesToRestore) {
    const entry = manifest.files[fileDiff.path];
    if (!entry) continue;
    const absTarget = safeResolveRelPathInRoot(projectRoot, fileDiff.path);
    if (!absTarget) continue;
    const blob = readObjectBlob(entry.sha256);
    if (!blob) {
      return {
        ok: false,
        status: 500,
        error: `Verified content blob missing mid-restore for ${fileDiff.path}. Safety checkpoint ${safetyCheckpoint.id} is intact.`,
      };
    }
    writeBufferAtomic(absTarget, blob);
    restoredFileCount += 1;
  }

  // 3. Remove newly added allowlisted source files that did not exist in target checkpoint
  //    (.data/, .git/, node_modules/, dist/, .env*, and PROJECT_DEVELOPMENT_RULEBOOK.md are NEVER touched)
  let removedFileCount = 0;
  for (const fileDiff of previewRes.preview.filesToRemove) {
    const absTarget = safeResolveRelPathInRoot(projectRoot, fileDiff.path);
    if (!absTarget || !fs.existsSync(absTarget)) continue;
    fs.unlinkSync(absTarget);
    removedFileCount += 1;
  }

  // 4. Commit restored source state in Git if available
  const postScan = scanTrackedProjectFiles(projectRoot);
  const gitRes = commitAndTagInGit(
    projectRoot,
    `restore-v${targetRecord.versionNumber}-${Date.now()}`,
    `[restore] Restored source code to checkpoint v${targetRecord.versionNumber} (${targetRecord.label})`,
    postScan.sortedPaths
  );

  // 5. Record in Change Log & Audit Log
  appendProjectChangeLog({
    versionLabel: `restore-to-v${targetRecord.versionNumber}`,
    taskDescription: `Safe source-code restore to checkpoint v${targetRecord.versionNumber}: ${targetRecord.label}`,
    filesModified: [
      ...previewRes.preview.filesToRestore.map((f) => f.path),
      ...previewRes.preview.filesToRemove.map((f) => f.path),
    ].slice(0, 60),
    systemsAffected: previewRes.preview.affectedSystems,
    newFunctionality: [],
    existingFunctionalityChanged: [
      `Restored ${restoredFileCount} file(s), removed ${removedFileCount} post-checkpoint source file(s); live player accounts & uploaded CMS assets preserved untouched.`,
    ],
    databaseMigrations: ['None (live database & CMS storage strictly preserved)'],
    assetsAddedOrReplaced: [],
    testsPerformed: ['Pre-restore SHA-256 integrity verification'],
    testResults: { passed: 1, total: 1, summary: 'Verified integrity & safety snapshot created prior to restore' },
    checkpointBeforeId: safetyCheckpoint.id,
    checkpointAfterId: targetRecord.id,
    gitCommitHash: gitRes.gitCommitHash,
    status: 'rolled_back',
    actor: cleanActor,
  });

  if (!pathsOverride) {
    try {
      appendDevAuditLog({
        actor: cleanActor,
        action: 'PROJECT_SOURCE_RESTORED',
        category: 'backup',
        safetyLevel: 'destructive',
        targetId: targetRecord.id,
        summary: `Restored source code to v${targetRecord.versionNumber} (${restoredFileCount} restored, ${removedFileCount} removed; safety ${safetyCheckpoint.id}; live data untouched).`,
        success: true,
      });
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    restoredCheckpoint: targetRecord,
    safetyCheckpoint,
    restoredFileCount,
    removedFileCount,
    gitCommitHash: gitRes.gitCommitHash,
  };
}

export function exportCheckpointBundle(
  checkpointId: string
):
  | {
      ok: true;
      fileName: string;
      bundle: {
        exportedAt: number;
        formatVersion: 1;
        checkpoint: ProjectCheckpointRecord;
        verification: ProjectCheckpointVerification;
        manifestFiles: Record<string, ManifestFileEntry>;
        relatedChangeLog: ProjectChangeLogEntry[];
        securityNote: string;
      };
    }
  | { ok: false; status: number; error: string } {
  if (!isSafeId(checkpointId)) {
    return { ok: false, status: 400, error: 'Invalid checkpoint identifier.' };
  }
  const record = listProjectCheckpoints().find((c) => c.id === checkpointId);
  if (!record) return { ok: false, status: 404, error: 'Checkpoint not found.' };
  const manifest = readCheckpointManifest(record);
  if (!manifest) return { ok: false, status: 500, error: 'Checkpoint manifest unavailable.' };
  const verification = verifyCheckpointIntegrity(checkpointId);
  const relatedChangeLog = listProjectChangeLog().filter(
    (e) => e.checkpointBeforeId === checkpointId || e.checkpointAfterId === checkpointId
  );

  return {
    ok: true,
    fileName: `loe-checkpoint-v${record.versionNumber}-${record.id}.json`,
    bundle: {
      exportedAt: Date.now(),
      formatVersion: 1,
      checkpoint: record,
      verification,
      manifestFiles: manifest.files,
      relatedChangeLog,
      securityNote: 'Source manifest export excludes secrets (.env*), password hashes, and live player PII.',
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Permanent Development Change Log
// ---------------------------------------------------------------------------

export function listProjectChangeLog(limit = 200): ProjectChangeLogEntry[] {
  const list = readJsonFile<ProjectChangeLogEntry[]>(getChangeLogPath(), []);
  return list.slice(0, Math.min(MAX_CHANGELOG_ENTRIES, Math.max(1, limit)));
}

export function appendProjectChangeLog(
  input: Omit<ProjectChangeLogEntry, 'id' | 'timestamp'>
): ProjectChangeLogEntry {
  const entry: ProjectChangeLogEntry = {
    id: `chg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: Date.now(),
    versionLabel: sanitizeText(input.versionLabel || 'unversioned', 64),
    taskDescription: sanitizeText(input.taskDescription || 'Development update', 300),
    filesModified: sanitizeStringArray(input.filesModified, 100, 180),
    systemsAffected: sanitizeStringArray(input.systemsAffected, 30, 80),
    newFunctionality: sanitizeStringArray(input.newFunctionality, 30, 240),
    existingFunctionalityChanged: sanitizeStringArray(input.existingFunctionalityChanged, 30, 240),
    databaseMigrations: sanitizeStringArray(input.databaseMigrations, 20, 240),
    assetsAddedOrReplaced: sanitizeStringArray(input.assetsAddedOrReplaced, 60, 180),
    testsPerformed: sanitizeStringArray(input.testsPerformed, 30, 180),
    testResults: {
      passed: Math.max(0, Number(input.testResults?.passed ?? 0)),
      total: Math.max(0, Number(input.testResults?.total ?? 0)),
      summary: sanitizeText(input.testResults?.summary ?? '', 200),
    },
    checkpointBeforeId: input.checkpointBeforeId ? sanitizeText(input.checkpointBeforeId, 100) : null,
    checkpointAfterId: input.checkpointAfterId ? sanitizeText(input.checkpointAfterId, 100) : null,
    gitCommitHash: input.gitCommitHash ? sanitizeText(input.gitCommitHash, 64) : null,
    status: (['completed', 'in_progress', 'failed', 'rolled_back'] as const).includes(input.status)
      ? input.status
      : 'completed',
    actor: sanitizeText(input.actor || 'Developer', 48) || 'Developer',
  };

  const existing = readJsonFile<ProjectChangeLogEntry[]>(getChangeLogPath(), []);
  const next = [entry, ...existing].slice(0, MAX_CHANGELOG_ENTRIES);
  writeBufferAtomic(getChangeLogPath(), JSON.stringify(next, null, 2));

  // Mirror sanitized change log into docs/CHANGE_LOG.json only when dataRoot belongs to this workspace (never during external-tmp test runs)
  const resolvedRoot = path.resolve(getProjectRoot());
  const resolvedData = path.resolve(getDataRoot());
  if (resolvedData.startsWith(resolvedRoot + path.sep)) {
    const docsMirror = safeResolveRelPathInRoot(resolvedRoot, 'docs/CHANGE_LOG.json');
    if (docsMirror) {
      try {
        writeBufferAtomic(docsMirror, JSON.stringify(next, null, 2));
      } catch {
        // Non-fatal if docs mirror is read-only
      }
    }
  }

  return entry;
}

// ---------------------------------------------------------------------------
// 5. Separate Database & Uploaded Asset Storage Backups
// ---------------------------------------------------------------------------

export function listPreservationDataBackups(): PreservationDataBackupRecord[] {
  return readJsonFile<PreservationDataBackupRecord[]>(getDataBackupsIndexPath(), []);
}

export function createPreservationDataBackup(
  scope: PreservationDataBackupScope,
  description: string,
  actor: string
): PreservationDataBackupRecord {
  const dataRoot = getDataRoot();
  const projectRoot = getProjectRoot();
  const now = Date.now();
  const id = `databkp-${scope}-${now}-${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${id}.json.gz`;
  const targetPath = safeResolveInDir(getDataBackupsDir(), fileName);
  if (!targetPath) throw new Error('Failed to resolve safe data backup file path.');

  const cleanActor = sanitizeText(actor || 'Developer', 48) || 'Developer';
  const cleanDesc = sanitizeText(description || `Separate ${scope} backup`, 180);

  const accountsPath = path.join(dataRoot, 'accounts.json');
  const rawAccounts = readJsonFile<{ accounts?: Record<string, unknown> }>(accountsPath, { accounts: {} });
  const playerAccountCount = Object.keys(rawAccounts.accounts ?? {}).length;

  const cardOverridesPath = path.join(dataRoot, 'dev-card-overrides.json');
  const rawCardOverrides = readJsonFile<Record<string, unknown>>(cardOverridesPath, {});

  const contentOverridesPath = path.join(dataRoot, 'dev-content-overrides.json');
  const rawContentOverrides = readJsonFile<Record<string, unknown>>(contentOverridesPath, {});

  const playtestPath = path.join(dataRoot, 'playtest-reports.json');
  const rawPlaytest = readJsonFile<unknown[]>(playtestPath, []);

  const cmsDir = path.join(dataRoot, 'cms');
  const cmsPublished = readJsonFile<{ version?: number }>(path.join(cmsDir, 'published.json'), { version: 0 });
  const cmsDraft = readJsonFile<Record<string, unknown>>(path.join(cmsDir, 'draft.json'), {});
  const cmsAssetsIndex = readJsonFile<Record<string, unknown>>(path.join(cmsDir, 'assets-index.json'), {});
  const cmsVersionsIndex = readJsonFile<unknown[]>(path.join(cmsDir, 'versions-index.json'), []);

  // Capture binary CMS uploaded assets (card artwork, playmats, portraits, cosmetics, banners)
  const cmsAssetBlobs: Record<string, { base64: string; sha256: string; byteSize: number }> = {};
  const cmsAssetsDir = path.join(cmsDir, 'assets');
  if ((scope === 'published_cms_and_assets' || scope === 'full_data_and_assets') && fs.existsSync(cmsAssetsDir)) {
    for (const entry of fs.readdirSync(cmsAssetsDir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue;
      const abs = safeResolveInDir(cmsAssetsDir, entry.name);
      if (!abs) continue;
      const buf = fs.readFileSync(abs);
      cmsAssetBlobs[entry.name] = {
        base64: buf.toString('base64'),
        sha256: sha256Buffer(buf),
        byteSize: buf.length,
      };
    }
  }

  // Capture cryptographic SHA-256 verification manifest of all static public/assets & src/assets files
  const staticAssetsManifest: Record<string, ManifestFileEntry> = {};
  const scan = scanTrackedProjectFiles(projectRoot);
  for (const rel of scan.sortedPaths) {
    if (rel.startsWith('public/assets/') || rel.startsWith('src/assets/')) {
      staticAssetsManifest[rel] = scan.files[rel];
    }
  }

  const payload: Record<string, unknown> = {
    version: 1,
    id,
    scope,
    createdAt: now,
    createdBy: cleanActor,
    description: cleanDesc,
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
  };

  if (scope === 'accounts_and_saves' || scope === 'full_data_and_assets') {
    payload.accountsDb = rawAccounts;
    payload.cardOverrides = rawCardOverrides;
    payload.contentOverrides = rawContentOverrides;
    payload.playtestReports = rawPlaytest;
  }
  if (scope === 'published_cms_and_assets' || scope === 'full_data_and_assets') {
    payload.cmsPublished = cmsPublished;
    payload.cmsDraft = cmsDraft;
    payload.cmsAssetsIndex = cmsAssetsIndex;
    payload.cmsVersionsIndex = cmsVersionsIndex;
    payload.cmsAssetBlobs = cmsAssetBlobs;
    payload.staticAssetsManifest = staticAssetsManifest;
  }

  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 6 });
  const sha256 = sha256Buffer(gz);
  writeBufferAtomic(targetPath, gz);

  const record: PreservationDataBackupRecord = {
    id,
    scope,
    description: cleanDesc,
    createdAt: now,
    createdBy: cleanActor,
    fileName,
    byteSize: gz.length,
    sha256,
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    counts: {
      playerAccounts: playerAccountCount,
      cmsPublishedVersion: Number(cmsPublished.version ?? 0),
      cmsUploadedAssets: Object.keys(cmsAssetBlobs).length || Object.keys(cmsAssetsIndex).length,
      staticPublicAssets: Object.keys(staticAssetsManifest).length,
      cardOverrides: Object.keys(rawCardOverrides).length,
    },
  };

  const existing = listPreservationDataBackups();
  const next = [record, ...existing];
  if (next.length > MAX_DATA_BACKUPS) {
    const pruned = next.splice(MAX_DATA_BACKUPS);
    for (const old of pruned) {
      const oldPath = safeResolveInDir(getDataBackupsDir(), old.fileName);
      if (oldPath && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore
        }
      }
    }
  }
  writeBufferAtomic(getDataBackupsIndexPath(), JSON.stringify(next, null, 2));

  if (!pathsOverride) {
    try {
      appendDevAuditLog({
        actor: cleanActor,
        action: 'PRESERVATION_DATA_BACKUP_CREATED',
        category: 'backup',
        safetyLevel: 'live-change',
        targetId: id,
        summary: `Created separate ${scope} backup (${record.byteSize} bytes, ${record.counts.playerAccounts} accounts, ${record.counts.cmsUploadedAssets} CMS assets).`,
        success: true,
      });
    } catch {
      // ignore
    }
  }

  return record;
}

export function verifyPreservationDataBackup(
  backupId: string
): { ok: boolean; exists: boolean; sha256Matches: boolean; record: PreservationDataBackupRecord | null; error?: string } {
  if (!isSafeId(backupId)) {
    return { ok: false, exists: false, sha256Matches: false, record: null, error: 'Invalid backup ID.' };
  }
  const record = listPreservationDataBackups().find((b) => b.id === backupId) ?? null;
  if (!record) {
    return { ok: false, exists: false, sha256Matches: false, record: null, error: 'Data backup record not found.' };
  }
  const fullPath = safeResolveInDir(getDataBackupsDir(), record.fileName);
  if (!fullPath || !fs.existsSync(fullPath)) {
    return { ok: false, exists: false, sha256Matches: false, record, error: 'Backup archive file missing on disk.' };
  }
  const gz = fs.readFileSync(fullPath);
  const sha256Matches = sha256Buffer(gz) === record.sha256;
  return {
    ok: sha256Matches,
    exists: true,
    sha256Matches,
    record,
    error: sha256Matches ? undefined : 'SHA-256 integrity mismatch on data backup archive.',
  };
}

// ---------------------------------------------------------------------------
// 6. Structured Project Inventory & Live Preservation Health Status
// ---------------------------------------------------------------------------

export function generateAndSaveProjectInventory(): ProjectInventorySummary {
  const projectRoot = getProjectRoot();
  const scan = scanTrackedProjectFiles(projectRoot);
  const countsBySystem: Record<string, number> = {};
  const sourceFiles: string[] = [];
  const publicAssetFiles: string[] = [];
  const documentationFiles: string[] = [];

  for (const rel of scan.sortedPaths) {
    const sys = classifyFileSystem(rel);
    countsBySystem[sys] = (countsBySystem[sys] ?? 0) + 1;
    if (rel.startsWith('src/') || rel === 'server.ts' || rel.startsWith('scripts/')) {
      sourceFiles.push(rel);
    } else if (rel.startsWith('public/')) {
      publicAssetFiles.push(rel);
    } else if (rel.endsWith('.md') || rel.startsWith('docs/')) {
      documentationFiles.push(rel);
    }
  }

  const summary: ProjectInventorySummary = {
    generatedAt: Date.now(),
    projectName: 'Legends of Equestria — Kayou My Little Pony TCG RPG',
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    totalTrackedFiles: scan.sortedPaths.length,
    totalTrackedBytes: scan.totalBytes,
    countsBySystem,
    sourceFiles,
    publicAssetFiles,
    documentationFiles,
    implementedSystems: [
      {
        name: 'Official 1,022-Card Database & Authoritative Classification',
        keyFiles: ['src/data/cards/cardDatabase.ts', 'src/data/cards/cardClassification.ts', 'public/assets/aistudio/kayou-mlp-tcg-cards_3e4f834c.json'],
        regressionCoverage: 'Card DB Integrity, Classification & Subtext Isolation (TEST I, TEST J, TEST W1)',
      },
      {
        name: 'Kayou MLP TCG v1.3.0 Rules Engine, Effect Resolver & Appear Abilities',
        keyFiles: ['src/engine/gameEngine.ts', 'src/engine/effectResolver.ts', 'src/engine/abilityRegistry.ts', 'src/engine/cardEffectCatalog.ts', 'src/engine/deckValidation.ts'],
        regressionCoverage: 'Opening Sequence, Combat, Events, Pre-plan, Disposal, BP03-GR11 & Appear Overhaul (TEST A–Q, TEST T1, TEST V1, TEST W2, TEST X3)',
      },
      {
        name: 'Battlefield Lane Order & Dual-Seat Perspective Compliance',
        keyFiles: ['src/engine/laneSystem.ts', 'src/screens/BattleArenaScreen.tsx', 'src/components/PlaymatZones.tsx'],
        regressionCoverage: 'Authoritative Lane 1/2/3 Order, Combat, Targeting, Pre-plan, Movement & WS Sync (TEST Z3)',
      },
      {
        name: 'Selectable Playmat Collection (Base + 3 + 10 Global Unlockable Playmats)',
        keyFiles: ['src/data/cosmetics/playmatCatalog.ts', 'src/components/PlaymatCollectionSection.tsx', 'src/components/PlaymatBackdropArt.tsx', 'src/components/dev/DevPlaymatsPanel.tsx'],
        regressionCoverage: 'Unlocking, Equipping, Dual-Side Multiplayer Sync & Global Publishing (TEST Z1)',
      },
      {
        name: 'Cosmetics, Wardrobe Studio, Saved Outfits & Card Sleeves',
        keyFiles: ['src/data/cosmetics/cosmeticCatalog.ts', 'src/data/cosmetics/sleeveCatalog.ts', 'src/data/cosmetics/profileCosmetics.ts', 'src/components/cosmetics/CosmeticVectorLayers.tsx'],
        regressionCoverage: '79+ Cosmetics, 11 Skins, 16 Sleeves, Anti-Clone Validation & v4/v5 Save Migration',
      },
      {
        name: 'Permanent Shared Card Artwork Storage & Bulk Artwork Importer',
        keyFiles: ['src/engine/artworkMatchingEngine.ts', 'src/engine/bulkArtworkImporter.ts', 'src/storage/cardArtworkStorage.ts', 'src/components/CardImageImporterModal.tsx', 'src/components/dev/DevSharedArtworkSyncPanel.tsx'],
        regressionCoverage: 'Bulk 220-Card Importer, Cross-Device Global Artwork Sync & Restart Persistence (TEST J, TEST Y1)',
      },
      {
        name: 'World Map, Storyline Campaign, Main/Side Quests, 24 NPCs & 24h Rolling Daily Tasks',
        keyFiles: ['src/data/locations/equestriaLocations.ts', 'src/data/campaign/storyCampaign.ts', 'src/data/characters/npcs.ts', 'src/game/progressionManager.ts', 'src/game/dailyTaskManager.ts', 'src/screens/WorldExploreScreen.tsx'],
        regressionCoverage: 'World Map Overhaul, 24 NPCs, 35 Quests, Server-Authoritative 24h Daily Tasks & Idempotent Claims (TEST S, TEST Z2)',
      },
      {
        name: 'Authoritative WebSocket Multiplayer, Reconnect, Chat & Social Systems',
        keyFiles: ['server.ts', 'src/multiplayer/wsClient.ts', 'src/social/socialClient.ts', 'src/chat/chatClient.ts', 'src/screens/TournamentsMultiplayerScreen.tsx'],
        regressionCoverage: 'Live 2-Account WS Rules, Effects, Pre-plan, Appear, Playmats, Lanes, Chat, Friends & Reconnect (TEST G, O, R2, T2, V2, W3, Z1, Z3)',
      },
      {
        name: 'Player Accounts, Auth & Versioned Save Persistence',
        keyFiles: ['src/server/accountStore.ts', 'src/storage/saveManager.ts', 'src/auth/authClient.ts'],
        regressionCoverage: 'Registration, Login, Idempotent Claims, 409 Stale-Tab Guard & v5 Save Migration',
      },
      {
        name: 'Developer Control Centre & Global CMS IMPORT TO GAME Publishing',
        keyFiles: ['src/screens/DeveloperCentreScreen.tsx', 'src/server/devCentreStore.ts', 'src/server/cmsStore.ts', 'src/game/cmsRuntimeRegistry.ts', 'src/components/dev/DevPublishCentrePanel.tsx'],
        regressionCoverage: 'Auth Guard, Validation Scanner, Ability Lab, Scoped Backups, Draft/Publish Isolation & Rollback (TEST U1, U2, X1, X2)',
      },
      {
        name: 'Permanent Project Preservation, Version Control & Safe Recovery',
        keyFiles: ['PROJECT_DEVELOPMENT_RULEBOOK.md', 'src/server/projectPreservationStore.ts', 'scripts/preservationCli.ts', 'src/components/dev/DevProjectPreservationPanel.tsx'],
        regressionCoverage: 'Git + Content-Addressed Checkpoints, Diff, Integrity, Separate DB/Asset Backups & Safe Restore (TEST Z4)',
      },
    ],
    persistentStoragePaths: [
      { path: 'LOE_DATA_DIR/accounts.json', purpose: 'Player accounts, profiles, v5 saves, decks, collections, cosmetics, equipped playmats, quests, chat & friends', backupScope: 'accounts_and_saves / full_data_and_assets' },
      { path: 'LOE_DATA_DIR/cms/published.json', purpose: 'Live global published CMS bundle served to all players via IMPORT TO GAME', backupScope: 'published_cms_and_assets / full_data_and_assets' },
      { path: 'LOE_DATA_DIR/cms/assets/*', purpose: 'Permanent shared uploaded artwork files (cards, playmats, cosmetics, portraits, banners, maps)', backupScope: 'published_cms_and_assets / full_data_and_assets' },
      { path: 'LOE_DATA_DIR/cms/versions/*', purpose: 'Historical published CMS snapshots for live content rollback', backupScope: 'published_cms_and_assets / full_data_and_assets' },
      { path: 'LOE_DATA_DIR/dev-backups/*', purpose: 'Scoped Developer Control Centre config overrides & disaster-recovery account snapshots', backupScope: 'devCentreStore scoped backups' },
      { path: 'LOE_DATA_DIR/preservation/checkpoints/*', purpose: 'SHA-256 verified source-code checkpoint manifests', backupScope: 'Source-code checkpoints (isolated from live player data)' },
      { path: 'LOE_DATA_DIR/preservation/objects/*', purpose: 'Deduplicated content-addressed gzipped source file blobs', backupScope: 'Source-code checkpoints' },
      { path: 'LOE_DATA_DIR/preservation/data-backups/*', purpose: 'Separate verified database & uploaded asset storage backups', backupScope: 'accounts_and_saves / published_cms_and_assets / full_data_and_assets' },
      { path: 'LOE_DATA_DIR/preservation/changelog.json', purpose: 'Permanent structured development change log (mirrored to docs/CHANGE_LOG.json)', backupScope: 'Source + Data' },
    ],
  };

  const inventoryPath = safeResolveRelPathInRoot(projectRoot, 'docs/PROJECT_INVENTORY.json');
  if (inventoryPath) {
    writeBufferAtomic(inventoryPath, JSON.stringify(summary, null, 2));
  }
  return summary;
}

export function readProjectRulebookAndInventory(): {
  rulebookMarkdown: string;
  inventory: ProjectInventorySummary | null;
} {
  const projectRoot = getProjectRoot();
  const rulebookPath = safeResolveRelPathInRoot(projectRoot, 'PROJECT_DEVELOPMENT_RULEBOOK.md');
  const rulebookMarkdown =
    rulebookPath && fs.existsSync(rulebookPath) ? fs.readFileSync(rulebookPath, 'utf8') : '';
  const invPath = safeResolveRelPathInRoot(projectRoot, 'docs/PROJECT_INVENTORY.json');
  const inventory =
    invPath && fs.existsSync(invPath) ? readJsonFile<ProjectInventorySummary | null>(invPath, null) : null;
  return { rulebookMarkdown, inventory };
}

export function getProjectPreservationStatus(): ProjectPreservationStatus {
  const projectRoot = getProjectRoot();
  const dataRoot = getDataRoot();
  const git = getGitHealth(projectRoot);
  const checkpoints = listProjectCheckpoints();
  const latestCheckpoint = checkpoints[0] ?? null;
  const changeLogs = listProjectChangeLog(500);
  const dataBackups = listPreservationDataBackups();

  let drift = {
    hasChangesSinceLatestCheckpoint: false,
    addedCount: 0,
    modifiedCount: 0,
    removedCount: 0,
    affectedSystems: [] as string[],
  };
  if (latestCheckpoint) {
    const cmp = compareProjectVersions(latestCheckpoint.id, 'WORKING_TREE');
    if (cmp.ok) {
      drift = {
        hasChangesSinceLatestCheckpoint:
          cmp.comparison.addedCount + cmp.comparison.modifiedCount + cmp.comparison.removedCount > 0,
        addedCount: cmp.comparison.addedCount,
        modifiedCount: cmp.comparison.modifiedCount,
        removedCount: cmp.comparison.removedCount,
        affectedSystems: cmp.comparison.affectedSystems,
      };
    }
  }

  const accountsPath = path.join(dataRoot, 'accounts.json');
  const accountsFileExists = fs.existsSync(accountsPath);
  const rawAccounts = readJsonFile<{ accounts?: Record<string, unknown> }>(accountsPath, { accounts: {} });
  const cmsPublished = readJsonFile<{ version?: number }>(path.join(dataRoot, 'cms', 'published.json'), { version: 0 });
  const cmsAssetsIndex = readJsonFile<Record<string, unknown>>(path.join(dataRoot, 'cms', 'assets-index.json'), {});
  const scan = scanTrackedProjectFiles(projectRoot);
  const staticPublicAssetCount = scan.sortedPaths.filter(
    (p) => p.startsWith('public/assets/') || p.startsWith('src/assets/')
  ).length;

  let interruptedTaskWarning: string | null = null;
  const openEntry = changeLogs.find((c) => c.status === 'in_progress' || c.status === 'failed');
  if (openEntry) {
    interruptedTaskWarning = `Detected ${openEntry.status.toUpperCase()} development task "${openEntry.taskDescription}" (${new Date(openEntry.timestamp).toISOString()}). Inspect diff against last good checkpoint before making further edits.`;
  } else if (latestCheckpoint && latestCheckpoint.kind === 'pre-change' && drift.hasChangesSinceLatestCheckpoint) {
    interruptedTaskWarning = `Latest checkpoint (${latestCheckpoint.id}) is a pre-change snapshot with ${drift.addedCount + drift.modifiedCount + drift.removedCount} uncheckpointed working-tree file change(s). Verify tests and save a post-change checkpoint or restore if interrupted.`;
  }

  const rulebookPath = safeResolveRelPathInRoot(projectRoot, 'PROJECT_DEVELOPMENT_RULEBOOK.md');
  const invPath = safeResolveRelPathInRoot(projectRoot, 'docs/PROJECT_INVENTORY.json');

  return {
    ...git,
    latestCheckpoint,
    checkpointCount: checkpoints.length,
    changeLogCount: changeLogs.length,
    dataBackupCount: dataBackups.length,
    workingTreeDrift: drift,
    protectedDataStatus: {
      dataRoot: path.basename(dataRoot),
      accountsFileExists,
      playerAccountCount: Object.keys(rawAccounts.accounts ?? {}).length,
      cmsPublishedVersion: Number(cmsPublished.version ?? 0),
      cmsAssetCount: Object.keys(cmsAssetsIndex).length,
      staticPublicAssetCount,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
    },
    interruptedTaskWarning,
    rulebookExists: Boolean(rulebookPath && fs.existsSync(rulebookPath)),
    inventoryExists: Boolean(invPath && fs.existsSync(invPath)),
  };
}
