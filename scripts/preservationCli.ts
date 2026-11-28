import {
  appendProjectChangeLog,
  compareProjectVersions,
  createPreservationDataBackup,
  createProjectCheckpoint,
  generateAndSaveProjectInventory,
  getProjectPreservationStatus,
  listProjectCheckpoints,
  verifyCheckpointIntegrity,
} from '../src/server/projectPreservationStore.ts';
import type { PreservationDataBackupScope, ProjectCheckpointKind } from '../src/types/devCentre.ts';

function parseArgs(argv: string[]): { command: string; flags: Record<string, string> } {
  const command = argv[0] ?? 'status';
  const flags: Record<string, string> = {};
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = 'true';
      }
    }
  }
  return { command, flags };
}

function main(): void {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (command === 'status') {
    const status = getProjectPreservationStatus();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (command === 'inventory') {
    const inv = generateAndSaveProjectInventory();
    console.log(
      `Saved docs/PROJECT_INVENTORY.json — ${inv.totalTrackedFiles} tracked files (${(inv.totalTrackedBytes / 1024 / 1024).toFixed(2)} MB) across ${Object.keys(inv.countsBySystem).length} systems.`
    );
    return;
  }

  if (command === 'checkpoint') {
    const allowedKinds: ProjectCheckpointKind[] = [
      'baseline',
      'pre-change',
      'post-change',
      'manual',
      'safety-pre-restore',
    ];
    const kind = allowedKinds.includes(flags.kind as ProjectCheckpointKind)
      ? (flags.kind as ProjectCheckpointKind)
      : 'manual';
    const label = flags.label || `CLI ${kind} checkpoint`;
    const actor = flags.actor || 'CLI Developer';
    const plannedSystems = flags.systems ? flags.systems.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const plannedFiles = flags.files ? flags.files.split(',').map((s) => s.trim()).filter(Boolean) : [];

    const record = createProjectCheckpoint({
      label,
      kind,
      actor,
      plannedSystems,
      plannedFiles,
    });
    console.log(
      `Checkpoint created: ${record.id} (v${record.versionNumber}, kind=${record.kind}, files=${record.fileCount}, git=${record.gitCommitHash ? record.gitCommitHash.slice(0, 10) : 'snapshot-only'})`
    );

    if (flags.changelog === 'true') {
      const entry = appendProjectChangeLog({
        versionLabel: `v${record.versionNumber}`,
        taskDescription: label,
        filesModified: plannedFiles,
        systemsAffected: plannedSystems,
        newFunctionality: flags.new ? flags.new.split('|').map((s) => s.trim()).filter(Boolean) : [],
        existingFunctionalityChanged: flags.changed ? flags.changed.split('|').map((s) => s.trim()).filter(Boolean) : [],
        databaseMigrations: flags.migrations ? flags.migrations.split('|').map((s) => s.trim()).filter(Boolean) : ['None'],
        assetsAddedOrReplaced: flags.assets ? flags.assets.split('|').map((s) => s.trim()).filter(Boolean) : [],
        testsPerformed: flags.tests ? flags.tests.split('|').map((s) => s.trim()).filter(Boolean) : [],
        testResults: {
          passed: Number(flags.passed ?? 0),
          total: Number(flags.total ?? 0),
          summary: flags.testSummary || '',
        },
        checkpointBeforeId: flags.before ?? null,
        checkpointAfterId: record.id,
        gitCommitHash: record.gitCommitHash,
        status: 'completed',
        actor,
      });
      console.log(`Change Log recorded: ${entry.id}`);
    }
    return;
  }

  if (command === 'verify') {
    const checkpoints = listProjectCheckpoints();
    if (checkpoints.length === 0) {
      console.log('No checkpoints found yet. Run: npm run checkpoint -- --kind baseline --label "Initial Baseline"');
      return;
    }
    let failed = 0;
    for (const cp of checkpoints) {
      const res = verifyCheckpointIntegrity(cp.id);
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  v${cp.versionNumber} ${cp.id} (${cp.label})`);
      if (!res.ok) {
        failed += 1;
        for (const issue of res.issues) console.log(`      - ${issue}`);
      }
    }
    if (failed > 0) process.exit(1);
    console.log(`Verified ${checkpoints.length}/${checkpoints.length} checkpoint(s) successfully.`);
    return;
  }

  if (command === 'compare') {
    const fromId = flags.from;
    const toId = flags.to ?? 'WORKING_TREE';
    if (!fromId) {
      console.error('Usage: tsx scripts/preservationCli.ts compare --from <checkpointId> [--to <checkpointId|WORKING_TREE>]');
      process.exit(1);
    }
    const res = compareProjectVersions(fromId, toId);
    if (!res.ok) {
      console.error(res.error);
      process.exit(1);
    }
    console.log(JSON.stringify(res.comparison, null, 2));
    return;
  }

  if (command === 'data-backup') {
    const allowed: PreservationDataBackupScope[] = [
      'accounts_and_saves',
      'published_cms_and_assets',
      'full_data_and_assets',
    ];
    const scope = allowed.includes(flags.scope as PreservationDataBackupScope)
      ? (flags.scope as PreservationDataBackupScope)
      : 'full_data_and_assets';
    const record = createPreservationDataBackup(
      scope,
      flags.label || `CLI ${scope} backup`,
      flags.actor || 'CLI Developer'
    );
    console.log(
      `Data & Asset Backup created: ${record.id} (${record.byteSize} bytes, SHA-256 ${record.sha256.slice(0, 12)}, accounts=${record.counts.playerAccounts}, cmsAssets=${record.counts.cmsUploadedAssets})`
    );
    return;
  }

  console.error(`Unknown preservation CLI command: ${command}`);
  process.exit(1);
}

main();
