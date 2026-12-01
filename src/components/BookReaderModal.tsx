import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  HardDrive,
  Image as ImageIcon,
  LogOut,
  Minimize2,
  Moon,
  NotebookPen,
  Plus,
  Sun,
  Trash2,
  Type
} from 'lucide-react';
import { listNotesForBook, saveNotesForBook } from '../storage/bookDb';
import type { BookRecord, ReadingNote, ReadingProgress, StorageBackendKind } from '../types/room';

interface BookReaderModalProps {
  book: BookRecord | null;
  isOpen: boolean;
  seatLabel: string;
  remainingSeconds: number;
  sessionTotalSeconds: number;
  initialProgress: ReadingProgress | null;
  storageBackend: StorageBackendKind;
  onProgressUpdate: (progress: ReadingProgress) => void;
  onBackToDesk?: () => void;
  onMinimize: () => void;
  onSwitchBook: () => void;
  onStandUp: () => void;
}

export const BookReaderModal: React.FC<BookReaderModalProps> = ({
  book,
  isOpen,
  seatLabel,
  remainingSeconds,
  sessionTotalSeconds,
  initialProgress,
  storageBackend,
  onProgressUpdate,
  onBackToDesk,
  onMinimize,
  onSwitchBook,
  onStandUp
}) => {
  const [chapterIdx, setChapterIdx] = useState(0);
  const [wallpaperIdx, setWallpaperIdx] = useState(0);
  const [galleryMode, setGalleryMode] = useState(false);
  const [darkPaper, setDarkPaper] = useState(false);
  const [fontSize, setFontSize] = useState(17);

  // Notes drawer state
  const [notesOpen, setNotesOpen] = useState(true);
  const [notes, setNotes] = useState<ReadingNote[]>([]);
  const [quoteInput, setQuoteInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [totalReadSec, setTotalReadSec] = useState(0);

  const textContainerRef = useRef<HTMLDivElement | null>(null);
  const totalReadSecRef = useRef(0);
  totalReadSecRef.current = totalReadSec;

  // Restore local reading progress & local notes whenever book opens or switches
  useEffect(() => {
    if (!book || !isOpen) return;
    const savedChapter = Math.min(
      Math.max(0, initialProgress?.chapterIndex ?? 0),
      Math.max(0, book.chapters.length - 1)
    );
    const savedWp = Math.min(
      Math.max(0, initialProgress?.wallpaperIndex ?? 0),
      Math.max(0, book.wallpapers.length - 1)
    );
    setChapterIdx(savedChapter);
    setWallpaperIdx(savedWp);
    setTotalReadSec(initialProgress?.totalReadingSeconds ?? 0);
    setGalleryMode(book.sourceType === 'image-book');

    let cancelled = false;
    void listNotesForBook(book.id).then((loaded) => {
      if (!cancelled) setNotes(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [book?.id, isOpen]);

  // Restore scroll position after chapter loads
  useEffect(() => {
    const el = textContainerRef.current;
    if (!el) return;
    if (initialProgress && initialProgress.chapterIndex === chapterIdx && initialProgress.scrollRatio > 0) {
      el.scrollTop = initialProgress.scrollRatio * Math.max(0, el.scrollHeight - el.clientHeight);
    } else {
      el.scrollTop = 0;
    }
  }, [book?.id, chapterIdx]);

  // Track active reading seconds & auto-save progress locally
  useEffect(() => {
    if (!isOpen || !book) return;
    const timer = window.setInterval(() => {
      setTotalReadSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, book?.id]);

  const emitProgress = (nextChapter = chapterIdx, nextWp = wallpaperIdx) => {
    if (!book) return;
    const el = textContainerRef.current;
    const maxScroll = el ? Math.max(1, el.scrollHeight - el.clientHeight) : 1;
    const scrollRatio = el ? Number((el.scrollTop / maxScroll).toFixed(3)) : 0;

    onProgressUpdate({
      bookId: book.id,
      chapterIndex: nextChapter,
      wallpaperIndex: nextWp,
      scrollRatio,
      totalReadingSeconds: totalReadSecRef.current,
      lastReadAt: Date.now()
    });
  };

  useEffect(() => {
    if (!isOpen || !book) return;
    emitProgress(chapterIdx, wallpaperIdx);
  }, [chapterIdx, wallpaperIdx, isOpen, book?.id]);

  useEffect(() => {
    if (!isOpen || !book) return;
    const syncTimer = window.setInterval(() => {
      emitProgress(chapterIdx, wallpaperIdx);
    }, 5000);
    return () => {
      window.clearInterval(syncTimer);
      emitProgress(chapterIdx, wallpaperIdx);
    };
  }, [isOpen, book?.id, chapterIdx, wallpaperIdx]);

  const { wpUrls, blobUrlsToRevoke } = useMemo(() => {
    if (!book) return { wpUrls: [], blobUrlsToRevoke: [] as string[] };
    const toRevoke: string[] = [];
    const list = book.wallpapers.map((wp) => {
      if (wp.url) {
        return { id: wp.id, name: wp.name, role: wp.role, url: wp.url };
      }
      const objUrl = wp.blob ? URL.createObjectURL(wp.blob) : '';
      if (objUrl) toRevoke.push(objUrl);
      return { id: wp.id, name: wp.name, role: wp.role, url: objUrl };
    });
    return { wpUrls: list, blobUrlsToRevoke: toRevoke };
  }, [book]);

  useEffect(() => {
    return () => {
      for (const u of blobUrlsToRevoke) URL.revokeObjectURL(u);
    };
  }, [blobUrlsToRevoke]);

  useEffect(() => {
    if (!isOpen || !book) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        if (galleryMode && wpUrls.length > 0) {
          setWallpaperIdx((i) => Math.min(wpUrls.length - 1, i + 1));
        } else {
          setChapterIdx((i) => Math.min(book.chapters.length - 1, i + 1));
        }
      } else if (e.key === 'ArrowLeft') {
        if (galleryMode && wpUrls.length > 0) {
          setWallpaperIdx((i) => Math.max(0, i - 1));
        } else {
          setChapterIdx((i) => Math.max(0, i - 1));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, book, galleryMode, wpUrls.length]);

  if (!isOpen || !book) return null;

  const activeWp = wpUrls[wallpaperIdx] ?? wpUrls[0] ?? null;
  const chapter = book.chapters[chapterIdx] ?? book.chapters[0];

  const mins = Math.floor(Math.max(0, remainingSeconds) / 60);
  const secs = Math.floor(Math.max(0, remainingSeconds) % 60);
  const timeText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isLowTime = remainingSeconds <= 20 || remainingSeconds <= sessionTotalSeconds * 0.15;

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim() && !quoteInput.trim()) return;
    const now = Date.now();
    const nextNote: ReadingNote = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      bookId: book.id,
      chapterIndex: chapterIdx,
      chapterTitle: chapter?.title ?? `第 ${chapterIdx + 1} 节`,
      quote: quoteInput.trim(),
      content: noteInput.trim(),
      createdAt: now,
      updatedAt: now
    };
    const nextList = [nextNote, ...notes];
    setNotes(nextList);
    setQuoteInput('');
    setNoteInput('');
    await saveNotesForBook(book.id, nextList);
  };

  const handleDeleteNote = async (noteId: string) => {
    const nextList = notes.filter((n) => n.id !== noteId);
    setNotes(nextList);
    await saveNotesForBook(book.id, nextList);
  };

  const handleExportMarkdown = () => {
    const lines = [
      `# 《${book.title}》读书笔记`,
      `- 作者：${book.author}`,
      `- 导出时间：${new Date().toLocaleString()}`,
      `- 当前阅读进度：第 ${chapterIdx + 1} / ${book.chapters.length} 节（累计 ${Math.round(totalReadSec / 60)} 分钟）`,
      ''
    ];
    for (const n of notes) {
      lines.push(`## ${n.chapterTitle}`);
      if (n.quote) lines.push(`> ${n.quote}`, '');
      if (n.content) lines.push(n.content, '');
      lines.push(`*记录于 ${new Date(n.createdAt).toLocaleString()}*`, '', '---', '');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book.title}-读书笔记.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={styles.overlay}>
      {activeWp?.url && (
        <div
          style={{
            ...styles.wallpaperLayer,
            backgroundImage: `url(${activeWp.url})`
          }}
        />
      )}
      <div
        style={{
          ...styles.scrim,
          background: darkPaper ? 'rgba(14, 17, 16, 0.72)' : 'rgba(28, 24, 18, 0.42)'
        }}
      />

      <div
        style={{
          ...styles.readerCard,
          background: darkPaper ? 'rgba(25, 29, 27, 0.94)' : 'rgba(253, 249, 241, 0.94)',
          color: darkPaper ? '#ede5d8' : '#251f19'
        }}
      >
        {/* Top Toolbar */}
        <div style={styles.toolbar}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{book.title}</div>
            <div style={{ fontSize: 12, opacity: 0.75, display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <span>座位：{seatLabel}</span>
              <span>·</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <HardDrive size={12} />
                {storageBackend === 'local-disk' ? '本地磁盘读写' : '浏览器本地库读写'}（0 上传）
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <div
              style={{
                ...styles.timerBadge,
                background: isLowTime ? 'rgba(217, 72, 59, 0.16)' : 'rgba(47, 93, 75, 0.14)',
                color: isLowTime ? '#c9382b' : darkPaper ? '#8dd3b3' : '#24523f'
              }}
            >
              <Clock size={14} /> 剩余 {timeText}
            </div>

            <button
              style={{
                ...styles.toolBtn,
                background: notesOpen ? 'rgba(47, 93, 75, 0.15)' : 'transparent'
              }}
              onClick={() => setNotesOpen((o) => !o)}
            >
              <NotebookPen size={14} /> 笔记 ({notes.length})
            </button>

            {wpUrls.length > 0 && (
              <button style={styles.toolBtn} onClick={() => setGalleryMode((g) => !g)}>
                <ImageIcon size={14} /> {galleryMode ? '切回文字' : '壁纸画廊'}
              </button>
            )}

            <button
              style={styles.toolBtn}
              onClick={() => setFontSize((f) => (f >= 21 ? 15 : f + 2))}
            >
              <Type size={14} /> {fontSize}px
            </button>

            <button style={styles.toolBtn} onClick={() => setDarkPaper((d) => !d)}>
              {darkPaper ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <button style={styles.toolBtn} onClick={onSwitchBook}>
              换书
            </button>

            {onBackToDesk && (
              <button
                style={{
                  ...styles.toolBtn,
                  background: 'rgba(47, 93, 75, 0.14)',
                  fontWeight: 700
                }}
                onClick={onBackToDesk}
              >
                <Minimize2 size={14} /> 桌面半沉浸
              </button>
            )}

            <button style={styles.toolBtn} onClick={onMinimize}>
              <Minimize2 size={14} /> 看周围
            </button>

            <button style={styles.leaveBtn} onClick={onStandUp}>
              <LogOut size={14} /> 离座
            </button>
          </div>
        </div>

        {/* Wallpaper Selector Strip */}
        {wpUrls.length > 0 && (
          <div style={styles.wpStrip}>
            <span style={{ fontSize: 11.5, opacity: 0.72, marginRight: 4 }}>书籍壁纸：</span>
            {wpUrls.map((wp, idx) => (
              <button
                key={wp.id}
                onClick={() => setWallpaperIdx(idx)}
                style={{
                  ...styles.wpPill,
                  background: idx === wallpaperIdx ? '#2f5d4b' : 'rgba(125, 110, 90, 0.14)',
                  color: idx === wallpaperIdx ? '#fff' : 'inherit'
                }}
              >
                {wp.name}
              </button>
            ))}
          </div>
        )}

        {/* Main Split: Reader Content + Local Notes Sidebar */}
        <div style={styles.mainArea}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {galleryMode && activeWp?.url ? (
              <div style={styles.galleryBody}>
                <img
                  src={activeWp.url}
                  alt={activeWp.name}
                  style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 12, objectFit: 'contain' }}
                />
              </div>
            ) : (
              <div ref={textContainerRef} style={styles.textBody} className="reader-scroll">
                <h2 style={{ fontSize: fontSize + 5, marginTop: 0, marginBottom: 18 }}>
                  {chapter?.title}
                </h2>
                <div style={{ fontSize, lineHeight: 1.9, whiteSpace: 'pre-wrap' }}>
                  {chapter?.content}
                </div>
              </div>
            )}

            <div style={styles.footer}>
              <button
                style={styles.pageBtn}
                disabled={galleryMode ? wallpaperIdx <= 0 : chapterIdx <= 0}
                onClick={() =>
                  galleryMode
                    ? setWallpaperIdx((i) => Math.max(0, i - 1))
                    : setChapterIdx((i) => Math.max(0, i - 1))
                }
              >
                <ChevronLeft size={16} /> 上一页
              </button>

              <span style={{ fontSize: 12.5, opacity: 0.8 }}>
                {galleryMode
                  ? `壁纸 ${wallpaperIdx + 1} / ${wpUrls.length}`
                  : `章节 ${chapterIdx + 1} / ${book.chapters.length} · 进度自动存本地`}
              </span>

              <button
                style={styles.pageBtn}
                disabled={
                  galleryMode
                    ? wallpaperIdx >= wpUrls.length - 1
                    : chapterIdx >= book.chapters.length - 1
                }
                onClick={() =>
                  galleryMode
                    ? setWallpaperIdx((i) => Math.min(wpUrls.length - 1, i + 1))
                    : setChapterIdx((i) => Math.min(book.chapters.length - 1, i + 1))
                }
              >
                下一页 <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Local Reading Notes Sidebar */}
          {notesOpen && (
            <aside
              style={{
                ...styles.notesPanel,
                background: darkPaper ? 'rgba(18, 22, 20, 0.72)' : 'rgba(244, 237, 225, 0.72)'
              }}
            >
              <div style={styles.notesHeader}>
                <span style={{ fontWeight: 700, fontSize: 13.5 }}>本地读书笔记</span>
                {notes.length > 0 && (
                  <button style={styles.exportBtn} onClick={handleExportMarkdown} title="导出为 Markdown">
                    <Download size={13} /> 导出 .md
                  </button>
                )}
              </div>

              <form onSubmit={handleAddNote} style={styles.noteForm}>
                <input
                  value={quoteInput}
                  onChange={(e) => setQuoteInput(e.target.value)}
                  placeholder="摘录原句（可选）"
                  style={{
                    ...styles.noteInput,
                    background: darkPaper ? 'rgba(255,255,255,0.08)' : '#fff',
                    color: 'inherit'
                  }}
                />
                <textarea
                  rows={3}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={`记录关于「${chapter?.title?.slice(0, 12) ?? '本节'}」的想法...`}
                  style={{
                    ...styles.noteInput,
                    resize: 'vertical',
                    background: darkPaper ? 'rgba(255,255,255,0.08)' : '#fff',
                    color: 'inherit'
                  }}
                />
                <button type="submit" style={styles.addNoteBtn}>
                  <Plus size={14} /> 保存笔记到本地
                </button>
              </form>

              <div style={styles.notesList} className="reader-scroll">
                {notes.length === 0 ? (
                  <div style={{ fontSize: 12, opacity: 0.65, textAlign: 'center', paddingTop: 20 }}>
                    暂无笔记，写下的内容仅保存在你本地端，不会上传服务器
                  </div>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        ...styles.noteCard,
                        background: darkPaper ? 'rgba(255,255,255,0.06)' : '#fffdf9'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <button
                          style={styles.jumpBtn}
                          onClick={() => setChapterIdx(Math.min(n.chapterIndex, book.chapters.length - 1))}
                          title="跳回该章节"
                        >
                          {n.chapterTitle.slice(0, 16)}
                        </button>
                        <button
                          style={styles.delNoteBtn}
                          onClick={() => void handleDeleteNote(n.id)}
                          title="删除笔记"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {n.quote && <div style={styles.quoteBlock}>“{n.quote}”</div>}
                      {n.content && <div style={{ fontSize: 12.5, lineHeight: 1.55, marginTop: 5 }}>{n.content}</div>}
                    </div>
                  ))
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 45,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  wallpaperLayer: {
    position: 'absolute',
    inset: 0,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    filter: 'blur(3px)',
    transform: 'scale(1.03)'
  },
  scrim: {
    position: 'absolute',
    inset: 0
  },
  readerCard: {
    position: 'relative',
    zIndex: 1,
    width: 'min(1140px, 100%)',
    height: 'min(88vh, 800px)',
    borderRadius: 20,
    border: '1px solid rgba(140, 118, 92, 0.25)',
    boxShadow: '0 24px 70px rgba(0, 0, 0, 0.36)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    backdropFilter: 'blur(12px)'
  },
  toolbar: {
    padding: '12px 18px',
    borderBottom: '1px solid rgba(128, 112, 92, 0.16)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap'
  },
  timerBadge: {
    padding: '5px 10px',
    borderRadius: 999,
    fontSize: 12.5,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  toolBtn: {
    padding: '6px 10px',
    borderRadius: 9,
    border: '1px solid rgba(128, 112, 92, 0.24)',
    background: 'transparent',
    color: 'inherit',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  leaveBtn: {
    padding: '6px 12px',
    borderRadius: 9,
    border: 'none',
    background: '#b3463c',
    color: '#fff',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  wpStrip: {
    padding: '7px 18px',
    borderBottom: '1px solid rgba(128, 112, 92, 0.12)',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    overflowX: 'auto'
  },
  wpPill: {
    padding: '4px 10px',
    borderRadius: 999,
    border: 'none',
    fontSize: 11.5,
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  mainArea: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden'
  },
  textBody: {
    flex: 1,
    overflowY: 'auto',
    padding: '28px 40px'
  },
  galleryBody: {
    flex: 1,
    padding: 20,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  footer: {
    padding: '10px 20px',
    borderTop: '1px solid rgba(128, 112, 92, 0.16)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  pageBtn: {
    padding: '7px 14px',
    borderRadius: 9,
    border: '1px solid rgba(128, 112, 92, 0.25)',
    background: 'transparent',
    color: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 4
  },
  notesPanel: {
    width: 310,
    borderLeft: '1px solid rgba(128, 112, 92, 0.16)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  notesHeader: {
    padding: '12px 14px',
    borderBottom: '1px solid rgba(128, 112, 92, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  exportBtn: {
    padding: '4px 9px',
    borderRadius: 7,
    border: '1px solid rgba(128, 112, 92, 0.24)',
    background: 'transparent',
    color: 'inherit',
    fontSize: 11.5,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 4
  },
  noteForm: {
    padding: 12,
    borderBottom: '1px solid rgba(128, 112, 92, 0.12)',
    display: 'flex',
    flexDirection: 'column',
    gap: 7
  },
  noteInput: {
    width: '100%',
    padding: '7px 9px',
    borderRadius: 8,
    border: '1px solid rgba(128, 112, 92, 0.24)',
    fontSize: 12.5,
    outline: 'none'
  },
  addNoteBtn: {
    padding: '7px 10px',
    borderRadius: 8,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5
  },
  notesList: {
    flex: 1,
    overflowY: 'auto',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 9
  },
  noteCard: {
    padding: 10,
    borderRadius: 10,
    border: '1px solid rgba(128, 112, 92, 0.18)'
  },
  jumpBtn: {
    border: 'none',
    background: 'rgba(47, 93, 75, 0.12)',
    color: '#2f5d4b',
    borderRadius: 6,
    padding: '2px 7px',
    fontSize: 11,
    fontWeight: 600,
    cursor: 'pointer'
  },
  delNoteBtn: {
    border: 'none',
    background: 'transparent',
    color: '#a34942',
    cursor: 'pointer',
    padding: 2
  },
  quoteBlock: {
    marginTop: 6,
    paddingLeft: 8,
    borderLeft: '2.5px solid #c29b61',
    fontSize: 11.5,
    opacity: 0.85,
    fontStyle: 'italic'
  }
};
