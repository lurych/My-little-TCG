import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  Coins,
  Compass,
  Database,
  FlaskConical,
  FolderClock,
  Gift,
  GitBranch,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Map as MapIcon,
  Menu,
  Palette,
  Rocket,
  ScanSearch,
  Settings,
  ShieldCheck,
  Swords,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { cardDB } from '../data/cards/cardDatabase';
import {
  fetchDevAuthStatus,
  fetchDevCardOverrides,
  fetchDevCmsState,
  fetchDevContentOverrides,
  fetchPublicCardOverrides,
} from '../dev/devApiClient';
import { DevAbilityLabPanel } from '../components/dev/DevAbilityLabPanel';
import { DevAssetManagerPanel } from '../components/dev/DevAssetManagerPanel';
import { DevAuthPromptCard } from '../components/dev/DevAuthGate';
import { DevBackupRestorePanel } from '../components/dev/DevBackupRestorePanel';
import { DevBannerBackgroundPanel } from '../components/dev/DevBannerBackgroundPanel';
import { DevCardArtworkRecoveryPanel } from '../components/dev/DevCardArtworkRecoveryPanel';
import { DevCardDatabasePanel } from '../components/dev/DevCardDatabasePanel';
import { DevCharacterSleevesPanel } from '../components/dev/DevCharacterSleevesPanel';
import { DevCosmeticsManagerPanel } from '../components/dev/DevCosmeticsManagerPanel';
import { DevDiagnosticsPanel } from '../components/dev/DevDiagnosticsPanel';
import { DevEconomyBalancePanel } from '../components/dev/DevEconomyBalancePanel';
import { DevImportHistoryPanel } from '../components/dev/DevImportHistoryPanel';
import { DevMatchSimulatorPanel } from '../components/dev/DevMatchSimulatorPanel';
import { DevMultiplayerAdminPanel } from '../components/dev/DevMultiplayerAdminPanel';
import { DevMultiplayerTestPanel } from '../components/dev/DevMultiplayerTestPanel';
import { DevNpcManagerPanel } from '../components/dev/DevNpcManagerPanel';
import { DevPlaymatsPanel } from '../components/dev/DevPlaymatsPanel';
import { DevProjectPreservationPanel } from '../components/dev/DevProjectPreservationPanel';
import { DevPublishCentrePanel } from '../components/dev/DevPublishCentrePanel';
import { DevSettingsSecurityPanel } from '../components/dev/DevSettingsSecurityPanel';
import { DevStoryDiagnosticsPanel } from '../components/dev/DevStoryDiagnosticsPanel';
import { DevStorylineEditorPanel } from '../components/dev/DevStorylineEditorPanel';
import { DevStoryQuestPanel } from '../components/dev/DevStoryQuestPanel';
import { DevUnlockablesPanel } from '../components/dev/DevUnlockablesPanel';
import { DevValidationScannerPanel } from '../components/dev/DevValidationScannerPanel';
import { DevWorldMapPanel } from '../components/dev/DevWorldMapPanel';
import type { CardImageOverride } from '../types/card';
import type { PlayerSaveState } from '../types/rpg';
import type {
  CmsDeveloperStateResponse,
  DevAuthStatus,
  DevCardOverride,
  DevContentOverrides,
  DevSectionId,
} from '../types/devCentre';

interface DeveloperCentreScreenProps {
  save?: PlayerSaveState;
  customImages: Record<string, CardImageOverride>;
  localOnlyImages?: Record<string, CardImageOverride>;
  initialSection?: DevSectionId;
  onReconcileSave?: () => void;
  onOpenArtworkImporter: (initialCardNumber?: string) => void;
  onOpenLegacyEffectLab: () => void;
  onOpenLegacyStabilityModal: () => void;
  onRefreshPublishedCms?: () => Promise<void> | void;
  onLockDeveloperMode: () => void;
  onClose: () => void;
}

interface NavSectionItem {
  id: DevSectionId;
  label: string;
  shortLabel: string;
  group: 'Content Studio' | 'Publishing & History' | 'Validation & Testing' | 'Operations & Security';
  icon: React.FC<{ className?: string }>;
}

const DEV_SECTIONS: NavSectionItem[] = [
  // Content Studio
  { id: 'cms-assets', label: 'Asset & Image Manager', shortLabel: 'Assets', group: 'Content Studio', icon: ImageIcon },
  { id: 'cosmetics', label: 'Cosmetics Manager', shortLabel: 'Cosmetics', group: 'Content Studio', icon: Palette },
  { id: 'character-sleeves', label: 'Character Victory Sleeves', shortLabel: 'Char Sleeves', group: 'Content Studio', icon: ShieldCheck },
  { id: 'cms-playmats', label: 'Playmat Manager', shortLabel: 'Playmats', group: 'Content Studio', icon: Layers },
  { id: 'cms-banners', label: 'Banners & Backgrounds', shortLabel: 'Banners', group: 'Content Studio', icon: Layers },
  { id: 'cms-world-map', label: 'World Map & Regions', shortLabel: 'World Map', group: 'Content Studio', icon: MapIcon },
  { id: 'cms-storyline', label: 'Storyline Editor', shortLabel: 'Storyline', group: 'Content Studio', icon: GitBranch },
  { id: 'story-quests', label: 'Quest & Side Quest Manager', shortLabel: 'Quests', group: 'Content Studio', icon: BookOpen },
  { id: 'cms-npcs', label: 'Characters & NPC Manager', shortLabel: 'NPCs', group: 'Content Studio', icon: UserCheck },
  { id: 'cms-unlockables', label: 'Unlockables Manager', shortLabel: 'Unlockables', group: 'Content Studio', icon: Gift },
  { id: 'card-database', label: 'Card Database & Importer', shortLabel: 'Cards', group: 'Content Studio', icon: Database },
  { id: 'card-artwork-recovery', label: 'Card Artwork Recovery', shortLabel: 'Recovery', group: 'Content Studio', icon: ImageIcon },

  // Publishing & History
  { id: 'cms-publishing', label: 'Content Publishing', shortLabel: 'Publish', group: 'Publishing & History', icon: Rocket },
  { id: 'cms-versions', label: 'Version History & Backups', shortLabel: 'Versions', group: 'Publishing & History', icon: History },
  { id: 'project-preservation', label: 'Project Preservation & Recovery', shortLabel: 'Preservation', group: 'Publishing & History', icon: ShieldCheck },

  // Validation & Testing (preserved existing tools)
  { id: 'story-diagnostics', label: 'Story & Quest Diagnostics', shortLabel: 'Story Audit', group: 'Validation & Testing', icon: Compass },
  { id: 'validation-scanner', label: 'Game Validation & Diagnostics', shortLabel: 'Validation', group: 'Validation & Testing', icon: ScanSearch },
  { id: 'ability-lab', label: 'Ability Testing Lab', shortLabel: 'Ability Lab', group: 'Validation & Testing', icon: FlaskConical },
  { id: 'match-simulator', label: 'Match Simulator', shortLabel: 'Match Sim', group: 'Validation & Testing', icon: Swords },
  { id: 'multiplayer-test', label: 'Multiplayer Sandbox', shortLabel: 'MP Sandbox', group: 'Validation & Testing', icon: Users },
  { id: 'economy-balance', label: 'Economy & Balancing', shortLabel: 'Economy', group: 'Validation & Testing', icon: Coins },

  // Operations & Security (preserved existing tools)
  { id: 'multiplayer-admin', label: 'Multiplayer Control Centre', shortLabel: 'MP Admin', group: 'Operations & Security', icon: Users },
  { id: 'diagnostics', label: 'Runtime Perf & Logs', shortLabel: 'Perf', group: 'Operations & Security', icon: Activity },
  { id: 'backups', label: 'Config Backups & Restore', shortLabel: 'Backups', group: 'Operations & Security', icon: Archive },
  { id: 'import-history', label: 'Artwork Import History', shortLabel: 'Imports', group: 'Operations & Security', icon: FolderClock },
  { id: 'settings-security', label: 'Security & Audit Log', shortLabel: 'Security', group: 'Operations & Security', icon: Settings },
];

export const DeveloperCentreScreen: React.FC<DeveloperCentreScreenProps> = ({
  save,
  customImages,
  localOnlyImages,
  initialSection = 'cms-assets',
  onReconcileSave,
  onOpenArtworkImporter,
  onOpenLegacyEffectLab,
  onOpenLegacyStabilityModal,
  onRefreshPublishedCms,
  onLockDeveloperMode,
  onClose,
}) => {
  const [activeSection, setActiveSection] = useState<DevSectionId>(initialSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAuthDrawer, setShowAuthDrawer] = useState(false);
  const [abilityLabCardId, setAbilityLabCardId] = useState<string | undefined>(undefined);

  const [authStatus, setAuthStatus] = useState<DevAuthStatus | null>(null);
  const [cmsState, setCmsState] = useState<CmsDeveloperStateResponse | null>(null);
  const [cardOverrides, setCardOverrides] = useState<Record<string, DevCardOverride>>(() =>
    cardDB.getAppliedOverrides()
  );
  const [contentOverrides, setContentOverrides] = useState<DevContentOverrides>({
    cosmetics: {},
    quests: {},
    updatedAt: 0,
  });

  const refreshServerState = useCallback(async () => {
    const statusRes = await fetchDevAuthStatus();
    if (statusRes.ok) {
      setAuthStatus(statusRes.data);
      if (statusRes.data.authenticated) {
        const [cardsRes, contentRes, cmsRes] = await Promise.all([
          fetchDevCardOverrides(),
          fetchDevContentOverrides(),
          fetchDevCmsState(),
        ]);
        if (cardsRes.ok) {
          cardDB.applyDevOverrides(cardsRes.data.overrides);
          setCardOverrides(cardsRes.data.overrides);
        }
        if (contentRes.ok) {
          setContentOverrides(contentRes.data.overrides);
        }
        if (cmsRes.ok) {
          setCmsState(cmsRes.data);
        }
        return;
      }
    }
    const pub = await fetchPublicCardOverrides();
    if (pub) {
      cardDB.applyDevOverrides(pub.overrides);
      setCardOverrides(pub.overrides);
      setContentOverrides(pub.contentOverrides);
    }
  }, []);

  useEffect(() => {
    void refreshServerState();
  }, [refreshServerState]);

  const activeNav = DEV_SECTIONS.find((s) => s.id === activeSection) ?? DEV_SECTIONS[0];
  const groups = [
    'Content Studio',
    'Publishing & History',
    'Validation & Testing',
    'Operations & Security',
  ] as const;

  const pendingDraftCount = cmsState?.diff.items.length ?? 0;
  const blockingCount = cmsState?.validation.blockingCount ?? 0;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0c0f24] text-slate-200">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-400">
            Legends of Equestria
          </div>
          <div className="truncate text-sm font-bold text-white">Developer Content Studio</div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-400 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {groups.map((grp) => (
          <div key={grp} className="space-y-1">
            <div className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {grp}
            </div>
            {DEV_SECTIONS.filter((s) => s.group === grp).map((item) => {
              const Icon = item.icon;
              const isSelected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-[42px] w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-xs font-medium transition ${
                    isSelected
                      ? 'bg-amber-500/15 text-amber-200 border border-amber-400/35 font-semibold'
                      : 'text-slate-300 border border-transparent hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className={`h-4 w-4 shrink-0 ${isSelected ? 'text-amber-300' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'cms-publishing' && pendingDraftCount > 0 && (
                    <span className="shrink-0 rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 tabular-nums">
                      {pendingDraftCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2 text-[11px]">
        <div className="flex items-center justify-between text-slate-400 tabular-nums">
          <span>Live Version</span>
          <span className="font-mono font-bold text-white">v{cmsState?.publishedMeta.version ?? 0}</span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Server Auth</span>
          <span className={`font-mono font-bold ${authStatus?.authenticated ? 'text-emerald-400' : 'text-amber-300'}`}>
            {authStatus?.authenticated ? 'VERIFIED' : 'READ-ONLY'}
          </span>
        </div>
        <button
          type="button"
          onClick={onLockDeveloperMode}
          className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Hide Dev Tools</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Legends of Equestria Game Development Control Centre"
      className="fixed inset-0 z-50 flex bg-[#080a19] text-slate-100"
    >
      {/* Desktop Sidebar (264px) */}
      <aside className="hidden w-[264px] shrink-0 border-r border-white/10 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[280px] max-w-[85vw] border-r border-white/10 shadow-2xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70"
          />
        </div>
      )}

      {/* Main Workspace Viewport */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar: Breadcrumb Left, IMPORT TO GAME + Auth + Close Right */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0d1026] px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 lg:hidden"
              aria-label="Open Developer Sections"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 truncate text-xs sm:text-sm">
              <span className="hidden text-slate-400 sm:inline">Dev Studio / </span>
              <span className="font-bold text-white">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Persistent IMPORT TO GAME Quick Action */}
            <button
              type="button"
              onClick={() => setActiveSection('cms-publishing')}
              className={`flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-extrabold tracking-wide transition ${
                blockingCount > 0
                  ? 'border border-rose-400/45 bg-rose-500/20 text-rose-100'
                  : pendingDraftCount > 0
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              <Rocket className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">IMPORT TO GAME</span>
              <span className="sm:hidden">IMPORT</span>
              {pendingDraftCount > 0 && (
                <span className="rounded bg-slate-950/30 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {pendingDraftCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAuthDrawer((v) => !v)}
              className={`flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                authStatus?.authenticated
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {authStatus?.authenticated ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{authStatus.actorLabel}</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {authStatus?.requiresFirstRunSetup ? 'Setup Auth' : 'Sign In'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
              <span className="hidden md:inline">Game</span>
            </button>
          </div>
        </header>

        {/* Mobile Quick Section Bar (Android thumb-friendly horizontal scroll) */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-[#0b0e21] px-3 py-2 lg:hidden">
          {DEV_SECTIONS.slice(0, 13).map((item) => {
            const Icon = item.icon;
            const sel = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${
                  sel
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/10 bg-[#121530] text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
          {/* Prompt dev auth cleanly when unauthenticated on CMS or Preservation panels */}
          {(showAuthDrawer ||
            (!authStatus?.authenticated &&
              (activeSection.startsWith('cms-') ||
                activeSection === 'project-preservation' ||
                activeSection === 'card-artwork-recovery'))) && (
            <DevAuthPromptCard
              authStatus={authStatus}
              compact
              onAuthenticated={() => {
                setShowAuthDrawer(false);
                void refreshServerState();
              }}
            />
          )}

          {activeSection === 'cms-assets' && (
            <DevAssetManagerPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'cosmetics' && (
            <DevCosmeticsManagerPanel
              authStatus={authStatus}
              contentOverrides={contentOverrides}
              cmsState={cmsState}
              onContentOverridesUpdated={(next) => {
                setContentOverrides(next);
                void refreshServerState();
              }}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'cms-playmats' && (
            <DevPlaymatsPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
              onJumpToPublish={() => setActiveSection('cms-publishing')}
            />
          )}

          {activeSection === 'cms-banners' && (
            <DevBannerBackgroundPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'cms-world-map' && (
            <DevWorldMapPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
              onJumpToPublish={() => setActiveSection('cms-publishing')}
            />
          )}

          {activeSection === 'cms-storyline' && (
            <DevStorylineEditorPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'story-quests' && (
            <DevStoryQuestPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
              onJumpToPublish={() => setActiveSection('cms-publishing')}
            />
          )}

          {activeSection === 'cms-npcs' && (
            <DevNpcManagerPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'cms-unlockables' && (
            <DevUnlockablesPanel
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
            />
          )}

          {activeSection === 'card-database' && (
            <DevCardDatabasePanel
              customImages={customImages}
              localOnlyImages={localOnlyImages}
              authStatus={authStatus}
              cardOverrides={cardOverrides}
              onOverridesUpdated={(next) => {
                setCardOverrides(next);
                void refreshServerState();
              }}
              onOpenArtworkImporter={onOpenArtworkImporter}
              onJumpToAbilityLab={(cardId) => {
                setAbilityLabCardId(cardId);
                setActiveSection('ability-lab');
              }}
              onJumpToPublish={() => setActiveSection('cms-publishing')}
              onArtworkUpdated={async () => {
                if (onRefreshPublishedCms) await onRefreshPublishedCms();
                await refreshServerState();
              }}
            />
          )}

          {activeSection === 'character-sleeves' && (
            <DevCharacterSleevesPanel authStatus={authStatus} />
          )}

          {activeSection === 'card-artwork-recovery' && (
            <DevCardArtworkRecoveryPanel
              authStatus={authStatus}
              customImages={customImages}
              onArtworkUpdated={async () => {
                if (onRefreshPublishedCms) await onRefreshPublishedCms();
                await refreshServerState();
              }}
            />
          )}

          {activeSection === 'cms-publishing' && (
            <DevPublishCentrePanel
              mode="publishing"
              authStatus={authStatus}
              cmsState={cmsState}
              onCmsStateUpdated={setCmsState}
              onJumpToSection={(sec) => setActiveSection(sec)}
              onPreviewInGameAndClose={onClose}
            />
          )}

          {activeSection === 'cms-versions' && (
            <div className="space-y-6">
              <DevPublishCentrePanel
                mode="versions"
                authStatus={authStatus}
                cmsState={cmsState}
                onCmsStateUpdated={setCmsState}
                onJumpToSection={(sec) => setActiveSection(sec)}
              />
              <DevBackupRestorePanel
                authStatus={authStatus}
                onAfterRestore={(cards, content) => {
                  setCardOverrides(cards);
                  setContentOverrides(content);
                  void refreshServerState();
                }}
              />
            </div>
          )}

          {activeSection === 'project-preservation' && (
            <DevProjectPreservationPanel authStatus={authStatus} />
          )}

          {activeSection === 'story-diagnostics' && (
            <DevStoryDiagnosticsPanel save={save} onReconcileSave={onReconcileSave} />
          )}

          {activeSection === 'validation-scanner' && (
            <DevValidationScannerPanel customImages={customImages} />
          )}

          {activeSection === 'ability-lab' && (
            <DevAbilityLabPanel
              customImages={customImages}
              initialCardId={abilityLabCardId}
              onOpenLegacyBatchLab={onOpenLegacyEffectLab}
            />
          )}

          {activeSection === 'match-simulator' && <DevMatchSimulatorPanel />}

          {activeSection === 'multiplayer-test' && (
            <DevMultiplayerTestPanel authStatus={authStatus} />
          )}

          {activeSection === 'multiplayer-admin' && (
            <DevMultiplayerAdminPanel authStatus={authStatus} />
          )}

          {activeSection === 'economy-balance' && <DevEconomyBalancePanel />}

          {activeSection === 'diagnostics' && (
            <DevDiagnosticsPanel onOpenLegacyStabilityModal={onOpenLegacyStabilityModal} />
          )}

          {activeSection === 'backups' && (
            <DevBackupRestorePanel
              authStatus={authStatus}
              onAfterRestore={(cards, content) => {
                setCardOverrides(cards);
                setContentOverrides(content);
                void refreshServerState();
              }}
            />
          )}

          {activeSection === 'import-history' && (
            <DevImportHistoryPanel
              authStatus={authStatus}
              customImages={customImages}
              onOpenArtworkImporter={() => onOpenArtworkImporter()}
            />
          )}

          {activeSection === 'settings-security' && (
            <DevSettingsSecurityPanel
              authStatus={authStatus}
              onRefreshAuth={() => void refreshServerState()}
              onLockDeveloperMode={onLockDeveloperMode}
            />
          )}
        </main>
      </div>
    </div>
  );
};
