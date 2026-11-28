import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteOrArchiveDevCmsAsset,
  getCmsAssetPreviewUrl,
  updateDevCmsAsset,
  uploadDevCmsAsset,
} from '../../dev/devApiClient';
import type {
  CmsAssetCategory,
  CmsAssetRecord,
  CmsDeveloperStateResponse,
  DevAuthStatus,
} from '../../types/devCentre';
import {
  CMS_ASSET_CATEGORY_OPTIONS,
  formatBytes,
  prepareImageFileForUpload,
} from './cmsImageUploadHelper';

interface DevAssetManagerPanelProps {
  authStatus: DevAuthStatus | null;
  cmsState: CmsDeveloperStateResponse | null;
  onCmsStateUpdated: (state: CmsDeveloperStateResponse) => void;
}

export const DevAssetManagerPanel: React.FC<DevAssetManagerPanelProps> = ({
  authStatus,
  cmsState,
  onCmsStateUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CmsAssetCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'draft' | 'published' | 'archived'>('ALL');
  const [uploadCategory, setUploadCategory] = useState<CmsAssetCategory>('dress_outfit');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<CmsAssetRecord | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Selected asset inline edit fields
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCat, setEditCat] = useState<CmsAssetCategory>('other');
  const [editTargetType, setEditTargetType] = useState<string>('');
  const [editTargetId, setEditTargetId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  const assets = useMemo(() => cmsState?.assets ?? [], [cmsState]);

  const duplicateShaSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assets) {
      if (a.status === 'archived') continue;
      counts.set(a.sha256, (counts.get(a.sha256) ?? 0) + 1);
    }
    return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([sha]) => sha));
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.assignedTargetId ?? '').toLowerCase().includes(q)
      );
    });
  }, [assets, categoryFilter, search, statusFilter]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? filteredAssets[0] ?? null,
    [assets, filteredAssets, selectedAssetId]
  );

  const selectAsset = (asset: CmsAssetRecord) => {
    setSelectedAssetId(asset.id);
    setEditName(asset.name);
    setEditDesc(asset.description);
    setEditCat(asset.category);
    setEditTargetType(asset.assignedTargetType ?? '');
    setEditTargetId(asset.assignedTargetId ?? '');
  };

  const handleFilesUpload = async (fileList: FileList | File[]) => {
    if (!authStatus?.authenticated) {
      setFeedback({ kind: 'err', text: 'Sign in with your Developer Passcode first to upload images.' });
      return;
    }
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setFeedback(null);
    let uploadedCount = 0;
    let duplicateWarnings = 0;
    let lastError: string | null = null;
    let latestState: CmsDeveloperStateResponse | null = null;
    let lastUploaded: CmsAssetRecord | null = null;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgressText(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
        try {
          const prepared = await prepareImageFileForUpload(file);
          const res = await uploadDevCmsAsset({
            name: prepared.baseName,
            category: uploadCategory,
            fileName: prepared.fileName,
            dataUrl: prepared.dataUrl,
            width: prepared.width,
            height: prepared.height,
          });
          if (res.ok) {
            uploadedCount += 1;
            if (res.data.duplicateOf) duplicateWarnings += 1;
            latestState = res.data.state;
            lastUploaded = res.data.asset;
          } else {
            lastError = res.error;
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Upload failed.';
        }
      }

      if (latestState) {
        onCmsStateUpdated(latestState);
      }
      if (lastUploaded) {
        selectAsset(lastUploaded);
      }

      if (uploadedCount > 0) {
        setFeedback({
          kind: duplicateWarnings > 0 || lastError ? 'warn' : 'ok',
          text: `Uploaded ${uploadedCount} image(s) as private draft.${duplicateWarnings > 0 ? ` ${duplicateWarnings} matched an existing image hash (duplicate notice).` : ''}${lastError ? ` Note: ${lastError}` : ''} Press IMPORT TO GAME when ready to publish globally.`,
        });
      } else {
        setFeedback({ kind: 'err', text: lastError || 'No files were uploaded.' });
      }
    } finally {
      setUploading(false);
      setUploadProgressText(null);
    }
  };

  const handleSaveMetadata = async () => {
    if (!selectedAsset || !authStatus?.authenticated) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await updateDevCmsAsset(selectedAsset.id, {
        name: editName.trim() || selectedAsset.name,
        description: editDesc.trim(),
        category: editCat,
        assignedTargetType: (editTargetType || null) as CmsAssetRecord['assignedTargetType'] | null,
        assignedTargetId: editTargetId.trim() || null,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setFeedback({ kind: 'ok', text: `Saved metadata for "${res.data.asset.name}".` });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReplaceImageFile = async (file: File) => {
    if (!selectedAsset || !authStatus?.authenticated) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const prepared = await prepareImageFileForUpload(file);
      const res = await updateDevCmsAsset(selectedAsset.id, {
        replaceDataUrl: prepared.dataUrl,
        replaceFileName: prepared.fileName,
        width: prepared.width,
        height: prepared.height,
      });
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setFeedback({
          kind: 'ok',
          text: `Replaced artwork for "${res.data.asset.name}" in-place without duplicating linked items.`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Replace failed.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteOrArchive = async (asset: CmsAssetRecord) => {
    if (!authStatus?.authenticated) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await deleteOrArchiveDevCmsAsset(asset.id);
      if (res.ok) {
        onCmsStateUpdated(res.data.state);
        setFeedback({
          kind: 'ok',
          text:
            res.data.mode === 'deleted_draft'
              ? `Deleted unpublished draft asset "${asset.name}".`
              : `Archived published asset "${asset.name}" (artwork preserved for existing player items).`,
        });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const draftCount = assets.filter((a) => a.status === 'draft').length;
  const pubCount = assets.filter((a) => a.status === 'published').length;
  const archCount = assets.filter((a) => a.status === 'archived').length;

  return (
    <div className="space-y-4">
      {/* Top Stats Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 text-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <span>Total Assets <strong className="text-white">{assets.length}</strong></span>
          <span>·</span>
          <span>Draft <strong className="text-amber-300">{draftCount}</strong></span>
          <span>·</span>
          <span>Published <strong className="text-emerald-300">{pubCount}</strong></span>
          <span>·</span>
          <span>Archived <strong className="text-slate-400">{archCount}</strong></span>
          {duplicateShaSet.size > 0 && (
            <>
              <span>·</span>
              <span className="text-amber-300 font-semibold">
                {duplicateShaSet.size} Duplicate Hash Group(s)
              </span>
            </>
          )}
        </div>
        <span className="text-[11px] text-slate-400">
          Persistent server storage · PNG, JPG, WebP, GIF (max 5 MB)
        </span>
      </div>

      {/* Upload Dropzone & Mobile Picker */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            void handleFilesUpload(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border-2 border-dashed p-4 transition ${
          dragActive
            ? 'border-amber-400 bg-amber-500/10'
            : 'border-white/15 bg-[#121530]'
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Upload className="h-4 w-4 text-amber-300" />
              <span>Upload Game Artwork & Images</span>
            </div>
            <p className="text-xs text-slate-400">
              Drag & drop multiple images here or tap Choose Images on mobile/desktop. Uploads save privately as drafts until you press IMPORT TO GAME.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Default upload category"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as CmsAssetCategory)}
              className="min-h-[42px] rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
            >
              {CMS_ASSET_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              ref={multiFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesUpload(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              disabled={!authStatus?.authenticated || uploading}
              onClick={() => multiFileInputRef.current?.click()}
              className="flex min-h-[42px] whitespace-nowrap items-center gap-1.5 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Uploading...' : 'Choose Images'}</span>
            </button>
          </div>
        </div>
        {uploadProgressText && (
          <div className="mt-2 font-mono text-[11px] text-amber-200">{uploadProgressText}</div>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/35 bg-emerald-950/30 text-emerald-200'
              : feedback.kind === 'warn'
                ? 'border-amber-400/35 bg-amber-950/30 text-amber-200'
                : 'border-rose-400/35 bg-rose-950/30 text-rose-200'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="grid gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assets by name, category, target ID..."
            className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#121530] pl-9 pr-3 text-xs text-white focus:border-amber-400 focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | CmsAssetCategory)}
          className="sm:col-span-3 min-h-[42px] rounded-lg border border-white/15 bg-[#121530] px-3 text-xs text-white"
        >
          <option value="ALL">All Categories ({assets.length})</option>
          {CMS_ASSET_CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'draft' | 'published' | 'archived')}
          className="sm:col-span-3 min-h-[42px] rounded-lg border border-white/15 bg-[#121530] px-3 text-xs text-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="draft">Draft Only ({draftCount})</option>
          <option value="published">Published ({pubCount})</option>
          <option value="archived">Archived ({archCount})</option>
        </select>
      </div>

      {/* Main Split: Visual Gallery + Asset Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#121530] p-3">
          {filteredAssets.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center text-xs text-slate-400">
              <ImageIcon className="mb-2 h-8 w-8 text-slate-500" />
              <div className="font-semibold text-slate-300">No assets match this filter</div>
              <p className="mt-1 max-w-xs">
                Upload artwork above for dresses, cosmetics, banners, NPC portraits, locations, or story scenes.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {filteredAssets.map((asset) => {
                const isSelected = selectedAsset?.id === asset.id;
                const isDup = duplicateShaSet.has(asset.sha256);
                const imgUrl = getCmsAssetPreviewUrl(asset);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => selectAsset(asset)}
                    className={`group overflow-hidden rounded-lg border text-left transition ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-white/10 bg-[#0b0d1f] hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                      <img
                        src={imgUrl}
                        alt={asset.name}
                        className="h-full w-full object-contain"
                      />
                      <span
                        className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          asset.status === 'published'
                            ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-400/35'
                            : asset.status === 'archived'
                              ? 'bg-slate-900/90 text-slate-400 border border-white/15'
                              : 'bg-amber-950/90 text-amber-300 border border-amber-400/35'
                        }`}
                      >
                        {asset.status}
                      </span>
                      {isDup && (
                        <span className="absolute right-1.5 top-1.5 rounded bg-amber-500/90 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-950">
                          DUP
                        </span>
                      )}
                    </div>
                    <div className="p-2 space-y-0.5">
                      <div className="truncate text-xs font-semibold text-white">{asset.name}</div>
                      <div className="truncate font-mono text-[10px] text-slate-400 tabular-nums">
                        {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                        {formatBytes(asset.byteSize)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Asset Inspector & Replace / Assign Controls */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#121530] p-4 space-y-3 text-xs">
          {selectedAsset ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] uppercase text-amber-300">{selectedAsset.id}</div>
                  <h3 className="truncate text-sm font-bold text-white">{selectedAsset.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(selectedAsset)}
                  className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Full Preview</span>
                </button>
              </div>

              <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#0b0d1f]">
                <img
                  src={getCmsAssetPreviewUrl(selectedAsset)}
                  alt={selectedAsset.name}
                  className="max-h-full max-w-full object-contain"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
                <div>Format: <span className="text-slate-200">{selectedAsset.mimeType}</span></div>
                <div>Size: <span className="text-slate-200">{formatBytes(selectedAsset.byteSize)}</span></div>
                <div>Dimensions: <span className="text-slate-200">{selectedAsset.width || '?'} × {selectedAsset.height || '?'}</span></div>
                <div>Status: <span className="text-amber-300 uppercase">{selectedAsset.status}</span></div>
              </div>

              <div className="space-y-2.5 border-t border-white/10 pt-3">
                <div>
                  <label className="block text-[11px] text-slate-300">Asset Display Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Category</label>
                  <select
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value as CmsAssetCategory)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  >
                    {CMS_ASSET_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300">Description / Notes</label>
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Where is this artwork used?"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-3 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-300">Assigned To</label>
                    <select
                      value={editTargetType}
                      onChange={(e) => setEditTargetType(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2 text-xs text-white"
                    >
                      <option value="">Unassigned</option>
                      <option value="cosmetic">Cosmetic</option>
                      <option value="banner">Banner / BG</option>
                      <option value="npc">NPC Portrait</option>
                      <option value="quest">Quest</option>
                      <option value="chapter">Story Chapter</option>
                      <option value="location">Location</option>
                      <option value="unlockable">Unlockable</option>
                      <option value="screen">UI Screen</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300">Target Item ID</label>
                    <input
                      type="text"
                      value={editTargetId}
                      onChange={(e) => setEditTargetId(e.target.value)}
                      placeholder="e.g. twilight_sparkle"
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0b0d1f] px-2.5 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || savingEdit}
                  onClick={() => void handleSaveMetadata()}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  <span>Save Details</span>
                </button>

                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handleReplaceImageFile(file);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={!authStatus?.authenticated || savingEdit}
                  onClick={() => replaceFileInputRef.current?.click()}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Replace Image</span>
                </button>

                <button
                  type="button"
                  disabled={!authStatus?.authenticated || savingEdit}
                  onClick={() => void handleDeleteOrArchive(selectedAsset)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
                >
                  {selectedAsset.status === 'draft' ? (
                    <>
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Draft</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      <span>Archive</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-slate-400">
              Select an uploaded asset on the left to inspect, replace, or assign it.
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Preview Modal */}
      {previewAsset && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#121530] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-white">{previewAsset.name}</div>
                <div className="font-mono text-[11px] text-slate-400">
                  {previewAsset.category} · {previewAsset.width || '?'}×{previewAsset.height || '?'} · {formatBytes(previewAsset.byteSize)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[65vh] items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#080a19] p-3">
              <img
                src={getCmsAssetPreviewUrl(previewAsset)}
                alt={previewAsset.name}
                className="max-h-[60vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
