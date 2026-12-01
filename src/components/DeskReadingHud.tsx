import React, { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Contrast,
  EyeOff,
  Glasses,
  Image as ImageIcon,
  LogOut,
  Maximize2,
  Minimize2,
  NotebookPen,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { GLASSES_OPTIONS } from '../data/presets';
import {
  MAX_DESK_BOOK_TILT_DEG,
  MIN_DESK_BOOK_TILT_DEG,
  type DeskFontScale,
  type DeskPaperTone
} from '../scene/deskBookBuilder';
import { listNotesForBook, saveNotesForBook } from '../storage/bookDb';
import type {
  BookRecord,
  CameraMode,
  DeskReadingScheme,
  GlassesStyle,
  ReadingNote
} from '../types/room';

export const GlassesViewportOverlay: React.FC<{
  glasses: GlassesStyle;
  cameraMode: CameraMode;
}> = ({ glasses, cameraMode }) => {
  if (glasses === 'none') return null;
  if (cameraMode !== 'desk-reading' && cameraMode !== 'first-person') return null;

  const isRound = glasses === 'round';
  const isHalf = glasses === 'half';
  const strokeColor = isRound
    ? 'rgba(182, 142, 74, 0.34)'
    : isHalf
      ? 'rgba(48, 56, 68, 0.36)'
      : 'rgba(26, 28, 34, 0.42)';
  const strokeWidth = isRound ? 5 : isHalf ? 7 : 9;

  return (
    <div style={overlayStyles.wrap} aria-hidden="true">
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="none"
        style={{ width: '100%', height: '100%', display: 'block' }}
      >
        <defs>
          <radialGradient id="lensSheen" cx="50%" cy="48%" r="55%">
            <stop offset="72%" stopColor="rgba(255,255,255,0)" />
            <stop offset="96%" stopColor="rgba(210, 234, 248, 0.07)" />
            <stop offset="100%" stopColor="rgba(25, 32, 38, 0.14)" />
          </radialGradient>
        </defs>

        <rect x="0" y="0" width="1600" height="900" fill="url(#lensSheen)" />

        {isRound ? (
          <g fill="none" stroke={strokeColor} strokeWidth={strokeWidth}>
            <ellipse cx="420" cy="465" rx="385" ry="375" />
            <ellipse cx="1180" cy="465" rx="385" ry="375" />
            <path d="M 785 370 Q 800 350 815 370" />
          </g>
        ) : isHalf ? (
          <g fill="none" stroke={strokeColor} strokeWidth={strokeWidth} strokeLinecap="round">
            <path d="M 45 145 Q 420 96 765 162" />
            <path d="M 835 162 Q 1180 96 1555 145" />
            <path d="M 765 162 Q 800 148 835 162" strokeWidth={5} />
          </g>
        ) : (
          <g fill="none" stroke={strokeColor} strokeWidth={strokeWidth}>
            <rect x="42" y="102" width="725" height="695" rx="54" />
            <rect x="833" y="102" width="725" height="695" rx="54" />
            <line x1="767" y1="210" x2="833" y2="210" strokeWidth={7} />
          </g>
        )}
      </svg>
    </div>
  );
};

type SecondaryMenuTab = 'none' | 'view' | 'layout' | 'schemes' | 'notes';

interface DeskReadingHudProps {
  book: BookRecord;
  chapterIndex: number;
  spreadIndex: number;
  totalSpreads: number;
  wallpaperIndex: number;
  galleryMode: boolean;
  paperTone: DeskPaperTone;
  contrastBoost: number;
  fontScale: DeskFontScale;
  deskDistance: number;
  deskBookScale: number;
  deskBookTiltDeg: number;
  deskLookYaw: number;
  deskLookPitch: number;
  glasses: GlassesStyle;
  schemes: DeskReadingScheme[];
  activeSchemeId: string | null;
  defaultSchemeId: string | null;
  collapsed: boolean;
  onPrevPage: () => void;
  onNextPage: () => void;
  onToggleGallery: () => void;
  onSelectWallpaper: (idx: number) => void;
  onSelectPaperTone: (tone: DeskPaperTone) => void;
  onContrastChange: (val: number) => void;
  onSelectFontScale: (scale: DeskFontScale) => void;
  onDistanceChange: (dist: number) => void;
  onBookScaleChange: (scale: number) => void;
  onBookTiltChange: (deg: number) => void;
  onGlassesChange: (glasses: GlassesStyle) => void;
  onSaveScheme: (name: string) => void;
  onUpdateScheme: (schemeId: string) => void;
  onApplyScheme: (scheme: DeskReadingScheme) => void;
  onToggleDefaultScheme: (schemeId: string) => void;
  onDeleteScheme: (schemeId: string) => void;
  onResetDefaults: () => void;
  onEnterImmersive: () => void;
  onHudHoverChange?: (hovered: boolean) => void;
  onSubMenuOpenChange?: (open: boolean) => void;
  onRecenterLook: () => void;
  onEnterFullReader: () => void;
  onSwitchBook: () => void;
  onExitDeskView: () => void;
  onStandUp: () => void;
}

const FONT_OPTIONS: Array<{ id: DeskFontScale; label: string }> = [
  { id: 'compact', label: '紧凑字号' },
  { id: 'normal', label: '标准字号' },
  { id: 'large', label: '大字护眼' }
];

const TONE_OPTIONS: Array<{ id: DeskPaperTone; label: string; swatch: string }> = [
  { id: 'parchment', label: '防眩羊皮', swatch: '#eadab8' },
  { id: 'ivory', label: '柔和米纸', swatch: '#f7f1e3' },
  { id: 'dark', label: '夜间深墨', swatch: '#222825' }
];

const FONT_LABELS: Record<DeskFontScale, string> = {
  compact: '紧凑',
  normal: '标准',
  large: '大字'
};

const TONE_LABELS: Record<DeskPaperTone, string> = {
  ivory: '米纸',
  parchment: '羊皮',
  dark: '深墨'
};

function toZoomPct(dist: number): number {
  return Math.round(((1.05 - dist) / (1.05 - 0.34)) * 100);
}

function formatLookSummary(yaw: number, pitch: number): string {
  const yawDeg = Math.round((yaw * 180) / Math.PI);
  const pitchDeg = Math.round((pitch * 180) / Math.PI);
  if (Math.abs(yawDeg) <= 1 && Math.abs(pitchDeg) <= 1) return '正视';
  const parts: string[] = [];
  if (Math.abs(yawDeg) > 1) parts.push(`左右${yawDeg > 0 ? `+${yawDeg}` : yawDeg}°`);
  if (Math.abs(pitchDeg) > 1) parts.push(`上下${pitchDeg > 0 ? `+${pitchDeg}` : pitchDeg}°`);
  return parts.join('/');
}

export const DeskReadingHud: React.FC<DeskReadingHudProps> = ({
  book,
  chapterIndex,
  spreadIndex,
  totalSpreads,
  wallpaperIndex,
  galleryMode,
  paperTone,
  contrastBoost,
  fontScale,
  deskDistance,
  deskBookScale,
  deskBookTiltDeg,
  deskLookYaw,
  deskLookPitch,
  glasses,
  schemes,
  activeSchemeId,
  defaultSchemeId,
  collapsed,
  onPrevPage,
  onNextPage,
  onToggleGallery,
  onSelectWallpaper,
  onSelectPaperTone,
  onContrastChange,
  onSelectFontScale,
  onDistanceChange,
  onBookScaleChange,
  onBookTiltChange,
  onGlassesChange,
  onSaveScheme,
  onUpdateScheme,
  onApplyScheme,
  onToggleDefaultScheme,
  onDeleteScheme,
  onResetDefaults,
  onEnterImmersive,
  onHudHoverChange,
  onSubMenuOpenChange,
  onRecenterLook,
  onEnterFullReader,
  onSwitchBook,
  onExitDeskView,
  onStandUp
}) => {
  const [activeMenu, setActiveMenu] = useState<SecondaryMenuTab>('none');
  const [notes, setNotes] = useState<ReadingNote[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [schemeNameInput, setSchemeNameInput] = useState('');

  useEffect(() => {
    let cancelled = false;
    void listNotesForBook(book.id).then((list) => {
      if (!cancelled) setNotes(list);
    });
    return () => {
      cancelled = true;
    };
  }, [book.id]);

  useEffect(() => {
    if (collapsed && activeMenu !== 'none') {
      setActiveMenu('none');
    }
  }, [collapsed, activeMenu]);

  useEffect(() => {
    onSubMenuOpenChange?.(activeMenu !== 'none');
  }, [activeMenu, onSubMenuOpenChange]);

  if (collapsed) {
    return null;
  }

  const isTurnedAway = Math.abs(deskLookYaw) > 0.03 || Math.abs(deskLookPitch) > 0.03;
  const zoomPct = toZoomPct(deskDistance);
  const lookSummary = formatLookSummary(deskLookYaw, deskLookPitch);
  const toggleMenu = (tab: Exclude<SecondaryMenuTab, 'none'>) => {
    setActiveMenu((prev) => (prev === tab ? 'none' : tab));
  };

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = noteInput.trim();
    if (!content) return;
    const chapter = book.chapters[chapterIndex] ?? book.chapters[0];
    const now = Date.now();
    const nextNote: ReadingNote = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      bookId: book.id,
      chapterIndex,
      chapterTitle: chapter?.title ?? `第 ${chapterIndex + 1} 节`,
      quote: '',
      content,
      createdAt: now,
      updatedAt: now
    };
    const nextList = [nextNote, ...notes];
    setNotes(nextList);
    setNoteInput('');
    await saveNotesForBook(book.id, nextList);
  };

  const handleCreateScheme = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveScheme(schemeNameInput);
    setSchemeNameInput('');
  };

  const renderMenuArrow = (tab: Exclude<SecondaryMenuTab, 'none'>) =>
    activeMenu === tab ? <ChevronDown size={13} /> : <ChevronUp size={13} />;

  const hoverHandlers = {
    onMouseEnter: () => onHudHoverChange?.(true),
    onMouseLeave: () => onHudHoverChange?.(false)
  };

  return (
    <div style={hudStyles.rootWrap}>
      {/* Level-2 Sub-Panels (shown on demand right above Level-1 bar) */}
      {activeMenu === 'view' && (
        <div style={hudStyles.subPanel} className="hud-glass" {...hoverHandlers}>
          <div style={hudStyles.panelHeader}>
            <div style={hudStyles.panelTitle}>
              <SlidersHorizontal size={14} color="#2f5d4b" />
              <span>视角与书架调节</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {isTurnedAway && (
                <button style={hudStyles.recenterBtn} onClick={onRecenterLook} title="回到正视书本视角 (R)">
                  <RotateCcw size={12} /> 回正视角
                </button>
              )}
              <button style={hudStyles.tinyBtn} onClick={() => setActiveMenu('schemes')}>
                保存为方案
              </button>
              <button style={hudStyles.closeBtn} onClick={() => setActiveMenu('none')} title="收起二级菜单">
                <X size={13} />
              </button>
            </div>
          </div>

          <div style={hudStyles.panelBody}>
            {/* Row A: Distance & Book Scale */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>视角远近</span>
              <div style={hudStyles.rowContent}>
                <button
                  style={hudStyles.iconBtn}
                  onClick={() => onDistanceChange(Math.min(1.05, deskDistance + 0.08))}
                  title="拉远视角（看更多周围）"
                >
                  <ZoomOut size={13} />
                </button>
                <label style={hudStyles.sliderLabel}>
                  <span style={{ fontSize: 11.5, color: '#51463a', minWidth: 52 }}>距 {zoomPct}%</span>
                  <input
                    type="range"
                    min={34}
                    max={105}
                    value={Math.round(deskDistance * 100)}
                    onChange={(e) => onDistanceChange(Number(e.target.value) / 100)}
                    style={{ width: 108, accentColor: '#2f5d4b', cursor: 'pointer' }}
                  />
                </label>
                <button
                  style={hudStyles.iconBtn}
                  onClick={() => onDistanceChange(Math.max(0.34, deskDistance - 0.08))}
                  title="拉近视角（看清书页文字）"
                >
                  <ZoomIn size={13} />
                </button>

                <div style={hudStyles.divider} />

                <label style={hudStyles.sliderLabel} title="微调桌面实体书本缩放">
                  <span style={{ fontSize: 11.5, color: '#51463a', minWidth: 66 }}>
                    书幅 {deskBookScale.toFixed(2)}x
                  </span>
                  <input
                    type="range"
                    min={84}
                    max={136}
                    value={Math.round(deskBookScale * 100)}
                    onChange={(e) => onBookScaleChange(Number(e.target.value) / 100)}
                    style={{ width: 92, accentColor: '#2f5d4b', cursor: 'pointer' }}
                  />
                </label>
              </div>
            </div>

            {/* Row B: Book Tilt Angle */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>书架倾角</span>
              <div style={hudStyles.rowContent}>
                <label style={hudStyles.sliderLabel} title="调节桌面书本倾斜角度（默认 60°）">
                  <span style={{ fontSize: 11.5, color: '#51463a', minWidth: 58 }}>
                    倾角 {Math.round(deskBookTiltDeg)}°
                  </span>
                  <input
                    type="range"
                    min={MIN_DESK_BOOK_TILT_DEG}
                    max={MAX_DESK_BOOK_TILT_DEG}
                    step={1}
                    value={Math.round(deskBookTiltDeg)}
                    onChange={(e) => onBookTiltChange(Number(e.target.value))}
                    style={{ width: 120, accentColor: '#2f5d4b', cursor: 'pointer' }}
                  />
                </label>
                {[30, 45, 60, 72].map((deg) => {
                  const active = Math.round(deskBookTiltDeg) === deg;
                  return (
                    <button
                      key={deg}
                      onClick={() => onBookTiltChange(deg)}
                      style={{
                        ...hudStyles.miniChip,
                        background: active ? '#2f5d4b' : 'rgba(255,255,255,0.72)',
                        color: active ? '#fff' : '#3a3229'
                      }}
                    >
                      {deg}°{deg === 60 ? '默认' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row C: Mouse Look Orientation & Glasses */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>朝向镜框</span>
              <div style={hudStyles.rowContent}>
                <span style={hudStyles.lookPill}>
                  拖拽朝向：{lookSummary}
                </span>
                {isTurnedAway && (
                  <button style={hudStyles.tinyBtn} onClick={onRecenterLook}>
                    <RotateCcw size={11} /> 归零正视
                  </button>
                )}
                <div style={hudStyles.divider} />
                <Glasses size={14} color="#4e4438" />
                {GLASSES_OPTIONS.map((g) => {
                  const active = glasses === g.id;
                  return (
                    <button
                      key={g.id}
                      onClick={() => onGlassesChange(g.id)}
                      style={{
                        ...hudStyles.miniChip,
                        background: active ? '#2f5d4b' : 'rgba(255,255,255,0.72)',
                        color: active ? '#fff' : '#3a3229'
                      }}
                    >
                      {g.id === 'none' ? '无镜框' : g.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeMenu === 'layout' && (
        <div style={hudStyles.subPanel} className="hud-glass" {...hoverHandlers}>
          <div style={hudStyles.panelHeader}>
            <div style={hudStyles.panelTitle}>
              <Type size={14} color="#2f5d4b" />
              <span>书页排版与纸面样式</span>
              <span style={hudStyles.headerSubHint}>可扩展排版配置区</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button style={hudStyles.tinyBtn} onClick={() => setActiveMenu('schemes')}>
                保存为方案
              </button>
              <button style={hudStyles.closeBtn} onClick={() => setActiveMenu('none')} title="收起二级菜单">
                <X size={13} />
              </button>
            </div>
          </div>

          <div style={hudStyles.panelBody}>
            {/* Row A: Font Scale */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>文字字号</span>
              <div style={hudStyles.rowContent}>
                {FONT_OPTIONS.map((opt) => {
                  const active = fontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => onSelectFontScale(opt.id)}
                      style={{
                        ...hudStyles.segBtn,
                        background: active ? '#2f5d4b' : 'rgba(255,255,255,0.75)',
                        color: active ? '#fff' : '#2a231c'
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row B: Paper Tone */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>纸张色调</span>
              <div style={hudStyles.rowContent}>
                {TONE_OPTIONS.map((opt) => {
                  const active = paperTone === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => onSelectPaperTone(opt.id)}
                      style={{
                        ...hudStyles.segBtn,
                        background: active ? '#2f5d4b' : 'rgba(255,255,255,0.75)',
                        color: active ? '#fff' : '#2a231c'
                      }}
                    >
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: '50%',
                          background: opt.swatch,
                          border: '1px solid rgba(0,0,0,0.22)'
                        }}
                      />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row C: Contrast & Gallery Mode */}
            <div style={hudStyles.panelRow}>
              <span style={hudStyles.rowLabel}>墨色对比</span>
              <div style={hudStyles.rowContent}>
                <label style={hudStyles.sliderLabel} title="调整书页文字对比度与墨色深度">
                  <Contrast size={13} color="#4e4438" />
                  <span style={{ fontSize: 11.5, color: '#51463a', minWidth: 64 }}>
                    对比 {Math.round(contrastBoost * 100)}%
                  </span>
                  <input
                    type="range"
                    min={90}
                    max={130}
                    value={Math.round(contrastBoost * 100)}
                    onChange={(e) => onContrastChange(Number(e.target.value) / 100)}
                    style={{ width: 116, accentColor: '#2f5d4b', cursor: 'pointer' }}
                  />
                </label>

                {book.wallpapers.length > 0 && (
                  <>
                    <div style={hudStyles.divider} />
                    <button
                      style={{
                        ...hudStyles.segBtn,
                        background: galleryMode ? '#2f5d4b' : 'rgba(255,255,255,0.75)',
                        color: galleryMode ? '#fff' : '#2a231c'
                      }}
                      onClick={onToggleGallery}
                    >
                      <ImageIcon size={13} /> {galleryMode ? '切回正文阅读' : '查看书籍插图'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {galleryMode && book.wallpapers.length > 0 && (
              <div style={hudStyles.panelRow}>
                <span style={hudStyles.rowLabel}>插图切换</span>
                <div style={hudStyles.rowContent}>
                  {book.wallpapers.map((wp, idx) => (
                    <button
                      key={wp.id}
                      onClick={() => onSelectWallpaper(idx)}
                      style={{
                        ...hudStyles.wpPill,
                        background: idx === wallpaperIndex ? '#2f5d4b' : 'rgba(255,255,255,0.75)',
                        color: idx === wallpaperIndex ? '#fff' : '#3a3229'
                      }}
                    >
                      {wp.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeMenu === 'schemes' && (
        <div style={hudStyles.subPanel} className="hud-glass" {...hoverHandlers}>
          <div style={hudStyles.panelHeader}>
            <div style={hudStyles.panelTitle}>
              <BookmarkCheck size={14} color="#2f5d4b" />
              <span>阅读方案（保存视角朝向 · 远近 · 倾角 · 排版）</span>
            </div>
            <button style={hudStyles.closeBtn} onClick={() => setActiveMenu('none')} title="收起二级菜单">
              <X size={13} />
            </button>
          </div>

          <div style={hudStyles.panelBody}>
            {/* Current Live Config Summary */}
            <div style={hudStyles.currentSummary}>
              <span>
                当前状态：朝向 <strong>{lookSummary}</strong> · 距 <strong>{zoomPct}%</strong> · 倾角{' '}
                <strong>{Math.round(deskBookTiltDeg)}°</strong> · 书幅{' '}
                <strong>{deskBookScale.toFixed(2)}x</strong> · {FONT_LABELS[fontScale]} ·{' '}
                {TONE_LABELS[paperTone]} · 对比 {Math.round(contrastBoost * 100)}%
              </span>
            </div>

            {/* Save Current Config as Scheme */}
            <form onSubmit={handleCreateScheme} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                value={schemeNameInput}
                onChange={(e) => setSchemeNameInput(e.target.value)}
                placeholder="输入方案名称（如：侧窗斜看 / 伏案近看，留空自动命名）"
                style={hudStyles.noteInput}
              />
              <button type="submit" style={hudStyles.primaryActionBtn}>
                <Save size={13} /> 保存当前配置
              </button>
              <button
                type="button"
                style={hudStyles.btn}
                onClick={onResetDefaults}
                title="恢复系统默认 60° 倾角、正视视角与排版"
              >
                <RotateCcw size={13} /> 恢复默认
              </button>
            </form>

            {/* Saved Schemes List */}
            {schemes.length === 0 ? (
              <div style={hudStyles.emptyBox}>
                尚未保存阅读方案。先拖拽好喜欢的阅读视角并在「视角」「排版」中调好参数，点击上方「保存当前配置」即可一键保存与复用。
              </div>
            ) : (
              <div style={hudStyles.schemeList} className="reader-scroll">
                {schemes.map((scheme) => {
                  const isDefault = defaultSchemeId === scheme.id;
                  const isCurrent = activeSchemeId === scheme.id;
                  return (
                    <div
                      key={scheme.id}
                      style={{
                        ...hudStyles.schemeCard,
                        borderColor: isCurrent ? 'rgba(47, 93, 75, 0.55)' : 'rgba(114, 92, 66, 0.2)',
                        background: isCurrent ? 'rgba(233, 244, 238, 0.88)' : 'rgba(255, 255, 255, 0.72)'
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12.5, color: '#261f18' }}>{scheme.name}</strong>
                          {isDefault && <span style={hudStyles.defaultBadge}>默认启动</span>}
                          {isCurrent && <span style={hudStyles.activeBadge}>已应用</span>}
                        </div>
                        <div style={{ fontSize: 11, color: '#5c5042', marginTop: 3 }}>
                          朝向 {formatLookSummary(scheme.deskLookYaw, scheme.deskLookPitch)} · 距{' '}
                          {toZoomPct(scheme.deskDistance)}% · 倾角 {Math.round(scheme.deskBookTiltDeg)}° ·
                          书幅 {scheme.deskBookScale.toFixed(2)}x · {FONT_LABELS[scheme.fontScale]} ·{' '}
                          {TONE_LABELS[scheme.paperTone]} · 对比 {Math.round(scheme.contrastBoost * 100)}%
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          style={hudStyles.applyBtn}
                          onClick={() => onApplyScheme(scheme)}
                          title="立即恢复此方案保存的所有视角与排版设置"
                        >
                          <Check size={12} /> 应用
                        </button>
                        <button
                          type="button"
                          style={hudStyles.tinyBtn}
                          onClick={() => onUpdateScheme(scheme.id)}
                          title="用当前参数覆盖更新此方案"
                        >
                          覆盖更新
                        </button>
                        <button
                          type="button"
                          style={{
                            ...hudStyles.tinyBtn,
                            background: isDefault ? '#2f5d4b' : 'rgba(255,255,255,0.8)',
                            color: isDefault ? '#fff' : '#3a3229'
                          }}
                          onClick={() => onToggleDefaultScheme(scheme.id)}
                          title={isDefault ? '取消默认方案' : '设为默认方案（下次进入时自动应用）'}
                        >
                          <Star size={11} style={{ verticalAlign: -1, marginRight: 2 }} />
                          {isDefault ? '已设默认' : '设为默认'}
                        </button>
                        <button
                          type="button"
                          style={hudStyles.trashBtn}
                          onClick={() => onDeleteScheme(scheme.id)}
                          title="删除此方案"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeMenu === 'notes' && (
        <div style={hudStyles.noteCard} className="hud-glass" {...hoverHandlers}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13 }}>
              <NotebookPen size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              桌面随记（第 {chapterIndex + 1} 节 · 本地存储 {notes.length} 条）
            </strong>
            <button style={hudStyles.tinyBtn} onClick={() => setActiveMenu('none')}>
              收起
            </button>
          </div>
          <form onSubmit={handleSaveQuickNote} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="记下当前阅读感想（只存本地）..."
              style={hudStyles.noteInput}
            />
            <button type="submit" style={hudStyles.noteSubmitBtn}>
              <Plus size={14} /> 保存
            </button>
          </form>
          {notes.slice(0, 3).map((n) => (
            <div key={n.id} style={hudStyles.noteItem}>
              <span style={{ opacity: 0.65, fontSize: 11 }}>{n.chapterTitle}：</span>
              <span>{n.content || n.quote}</span>
            </div>
          ))}
        </div>
      )}

      {/* Quick Wallpaper Switcher Pill when browsing gallery with Level-2 closed */}
      {activeMenu === 'none' && galleryMode && book.wallpapers.length > 0 && (
        <div style={hudStyles.wpRow} className="hud-glass" {...hoverHandlers}>
          {book.wallpapers.map((wp, idx) => (
            <button
              key={wp.id}
              onClick={() => onSelectWallpaper(idx)}
              style={{
                ...hudStyles.wpPill,
                background: idx === wallpaperIndex ? '#2f5d4b' : 'rgba(255,255,255,0.65)',
                color: idx === wallpaperIndex ? '#fff' : '#3a3229'
              }}
            >
              {wp.name}
            </button>
          ))}
        </div>
      )}

      {/* Level-1 Primary Dock */}
      <div style={hudStyles.bar} className="hud-glass" {...hoverHandlers}>
        {/* Page turning */}
        <div style={hudStyles.cluster}>
          <button
            style={hudStyles.btn}
            onClick={onPrevPage}
            disabled={chapterIndex <= 0 && spreadIndex <= 0}
            title="上一页 (←)"
          >
            <ChevronLeft size={14} /> 上页
          </button>
          <span style={hudStyles.pageStatus}>
            《{book.title.slice(0, 7)}》{chapterIndex + 1}/{book.chapters.length}节 · 第
            {spreadIndex + 1}/{Math.max(1, totalSpreads)}页
          </span>
          <button
            style={hudStyles.btn}
            onClick={onNextPage}
            disabled={chapterIndex >= book.chapters.length - 1 && spreadIndex >= totalSpreads - 1}
            title="下一页 (→)"
          >
            下页 <ChevronRight size={14} />
          </button>
        </div>

        <div style={hudStyles.divider} />

        {/* Level-2 Menu Entry Triggers */}
        <div style={hudStyles.cluster}>
          <button
            style={{
              ...hudStyles.menuTriggerBtn,
              background: activeMenu === 'view' ? '#2f5d4b' : 'rgba(255,255,255,0.82)',
              color: activeMenu === 'view' ? '#fff' : '#2a231c'
            }}
            onClick={() => toggleMenu('view')}
            title="视角远近、朝向、书架倾角、书幅与镜框"
          >
            <SlidersHorizontal size={13} /> 视角 {renderMenuArrow('view')}
          </button>

          <button
            style={{
              ...hudStyles.menuTriggerBtn,
              background: activeMenu === 'layout' ? '#2f5d4b' : 'rgba(255,255,255,0.82)',
              color: activeMenu === 'layout' ? '#fff' : '#2a231c'
            }}
            onClick={() => toggleMenu('layout')}
            title="字号、纸色、对比度与后续排版设置"
          >
            <Type size={13} /> 排版 {renderMenuArrow('layout')}
          </button>

          <button
            style={{
              ...hudStyles.menuTriggerBtn,
              background: activeMenu === 'schemes' ? '#2f5d4b' : 'rgba(255,255,255,0.82)',
              color: activeMenu === 'schemes' ? '#fff' : '#2a231c'
            }}
            onClick={() => toggleMenu('schemes')}
            title="保存当前配置为方案，或一键应用已保存方案"
          >
            <BookmarkCheck size={13} /> 方案
            {schemes.length > 0 ? `(${schemes.length})` : ''} {renderMenuArrow('schemes')}
          </button>

          <button
            style={{
              ...hudStyles.menuTriggerBtn,
              background: activeMenu === 'notes' ? '#2f5d4b' : 'rgba(255,255,255,0.82)',
              color: activeMenu === 'notes' ? '#fff' : '#2a231c'
            }}
            onClick={() => toggleMenu('notes')}
          >
            <NotebookPen size={13} /> 笔记({notes.length})
          </button>
        </div>

        <div style={hudStyles.divider} />

        {/* Core Actions */}
        <div style={hudStyles.cluster}>
          {isTurnedAway && (
            <button style={hudStyles.recenterBtn} onClick={onRecenterLook} title="回到正视书本视角 (R)">
              <RotateCcw size={13} /> 回正看书
            </button>
          )}

          <button
            style={hudStyles.btn}
            onClick={() => {
              setActiveMenu('none');
              onHudHoverChange?.(false);
              onEnterImmersive();
            }}
            title="立即收起四周界面进入纯享阅读（鼠标停在底部原菜单区 2 秒不动可唤出）"
          >
            <EyeOff size={13} /> 一键沉浸
          </button>

          <button style={hudStyles.btn} onClick={onSwitchBook}>
            <BookOpen size={13} /> 换书
          </button>

          <button style={hudStyles.immersiveBtn} onClick={onEnterFullReader}>
            <Maximize2 size={13} /> 全沉浸阅读
          </button>

          <button style={hudStyles.btn} onClick={onExitDeskView} title="切回自由视角查看馆内">
            <Minimize2 size={13} /> 收起桌面
          </button>

          <button style={hudStyles.dangerBtn} onClick={onStandUp}>
            <LogOut size={13} /> 离座
          </button>
        </div>
      </div>
    </div>
  );
};

const overlayStyles: Record<string, React.CSSProperties> = {
  wrap: {
    position: 'fixed',
    inset: 0,
    zIndex: 12,
    pointerEvents: 'none'
  }
};

const hudStyles: Record<string, React.CSSProperties> = {
  rootWrap: {
    position: 'fixed',
    bottom: 10,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 32,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    maxWidth: 'calc(100vw - 24px)',
    pointerEvents: 'none'
  },
  bar: {
    pointerEvents: 'auto',
    borderRadius: 14,
    padding: '6px 10px',
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 7
  },
  subPanel: {
    pointerEvents: 'auto',
    width: 'min(700px, calc(100vw - 28px))',
    borderRadius: 14,
    padding: '10px 12px'
  },
  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 8,
    marginBottom: 8,
    borderBottom: '1px solid rgba(114, 92, 66, 0.16)'
  },
  panelTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 13,
    fontWeight: 700,
    color: '#2a231c'
  },
  headerSubHint: {
    fontSize: 11,
    fontWeight: 500,
    color: '#736555',
    background: 'rgba(114, 92, 66, 0.1)',
    borderRadius: 999,
    padding: '2px 7px'
  },
  panelBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8
  },
  panelRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap'
  },
  rowLabel: {
    fontSize: 11.5,
    fontWeight: 700,
    color: '#5b4e40',
    minWidth: 54
  },
  rowContent: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1
  },
  lookPill: {
    fontSize: 11.5,
    fontWeight: 600,
    color: '#4b4034',
    background: 'rgba(255,255,255,0.65)',
    border: '1px solid rgba(114, 92, 66, 0.16)',
    borderRadius: 7,
    padding: '4px 8px'
  },
  cluster: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap'
  },
  divider: {
    width: 1,
    height: 18,
    background: 'rgba(92, 76, 56, 0.2)'
  },
  btn: {
    border: '1px solid rgba(114, 92, 66, 0.22)',
    background: 'rgba(255,255,255,0.78)',
    color: '#2a231c',
    borderRadius: 8,
    padding: '5px 9px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  menuTriggerBtn: {
    border: '1px solid rgba(47, 93, 75, 0.26)',
    borderRadius: 8,
    padding: '5px 9px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  segBtn: {
    border: '1px solid rgba(114, 92, 66, 0.22)',
    borderRadius: 8,
    padding: '5px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    border: '1px solid rgba(114, 92, 66, 0.2)',
    background: 'rgba(255,255,255,0.75)',
    color: '#3a3229',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    border: '1px solid rgba(114, 92, 66, 0.22)',
    background: 'rgba(255,255,255,0.78)',
    color: '#2a231c',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  miniChip: {
    border: '1px solid rgba(114, 92, 66, 0.2)',
    borderRadius: 7,
    padding: '4px 8px',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer'
  },
  sliderLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '4px 8px',
    background: 'rgba(255,255,255,0.62)',
    border: '1px solid rgba(114, 92, 66, 0.14)',
    borderRadius: 8
  },
  pageStatus: {
    fontSize: 12,
    fontWeight: 700,
    color: '#2e251d',
    padding: '0 3px',
    whiteSpace: 'nowrap'
  },
  recenterBtn: {
    border: 'none',
    background: '#d97706',
    color: '#fff',
    borderRadius: 8,
    padding: '5px 9px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  immersiveBtn: {
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    borderRadius: 8,
    padding: '5px 10px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    boxShadow: '0 4px 12px rgba(47, 93, 75, 0.28)'
  },
  dangerBtn: {
    border: 'none',
    background: '#b3463c',
    color: '#fff',
    borderRadius: 8,
    padding: '5px 9px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  currentSummary: {
    fontSize: 11.5,
    color: '#4b4034',
    background: 'rgba(255, 255, 255, 0.65)',
    border: '1px solid rgba(114, 92, 66, 0.15)',
    borderRadius: 8,
    padding: '6px 9px'
  },
  primaryActionBtn: {
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    borderRadius: 8,
    padding: '6px 11px',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  schemeList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    maxHeight: 185,
    overflowY: 'auto',
    paddingRight: 2
  },
  schemeCard: {
    border: '1px solid rgba(114, 92, 66, 0.2)',
    borderRadius: 10,
    padding: '7px 10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap'
  },
  defaultBadge: {
    fontSize: 10.5,
    fontWeight: 700,
    color: '#92400e',
    background: 'rgba(245, 158, 11, 0.18)',
    borderRadius: 999,
    padding: '1px 7px'
  },
  activeBadge: {
    fontSize: 10.5,
    fontWeight: 700,
    color: '#1b5e3f',
    background: 'rgba(47, 93, 75, 0.16)',
    borderRadius: 999,
    padding: '1px 7px'
  },
  applyBtn: {
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    borderRadius: 7,
    padding: '4px 9px',
    fontSize: 11.5,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3
  },
  trashBtn: {
    border: '1px solid rgba(179, 70, 60, 0.25)',
    background: 'rgba(255, 255, 255, 0.78)',
    color: '#b3463c',
    borderRadius: 7,
    padding: '4px 6px',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyBox: {
    fontSize: 12,
    color: '#6b5e4f',
    background: 'rgba(255,255,255,0.52)',
    borderRadius: 8,
    padding: '10px 12px',
    textAlign: 'center'
  },
  wpRow: {
    pointerEvents: 'auto',
    borderRadius: 999,
    padding: '5px 10px',
    display: 'flex',
    gap: 6,
    flexWrap: 'wrap'
  },
  wpPill: {
    border: '1px solid rgba(114, 92, 66, 0.2)',
    borderRadius: 999,
    padding: '3px 10px',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer'
  },
  noteCard: {
    pointerEvents: 'auto',
    width: 'min(480px, 92vw)',
    borderRadius: 14,
    padding: '10px 12px'
  },
  tinyBtn: {
    border: '1px solid rgba(0,0,0,0.14)',
    background: 'rgba(255,255,255,0.78)',
    borderRadius: 7,
    padding: '4px 8px',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3
  },
  noteInput: {
    flex: 1,
    minWidth: 180,
    borderRadius: 8,
    border: '1px solid rgba(114, 92, 66, 0.28)',
    padding: '6px 9px',
    fontSize: 12.5,
    background: '#fff'
  },
  noteSubmitBtn: {
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    borderRadius: 8,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4
  },
  noteItem: {
    fontSize: 12,
    lineHeight: 1.45,
    padding: '4px 6px',
    borderTop: '1px solid rgba(114, 92, 66, 0.12)'
  }
};
