import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  decodeSmartText,
  formatBytes,
  processWallpaperFile,
  splitTextIntoChapters
} from '../storage/bookDb';
import type { BookRecord, BookWallpaper, ReadingProgress, StorageStats } from '../types/room';

interface BookShelfModalProps {
  isOpen: boolean;
  books: BookRecord[];
  progressMap: Record<string, ReadingProgress>;
  storageStats: StorageStats;
  isSeated: boolean;
  onSelectBookToRead: (book: BookRecord) => void;
  onImportBook: (book: BookRecord) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onClose: () => void;
}

const COVER_PALETTES = ['#3f6a58', '#365563', '#7a4b52', '#705841', '#53496e', '#3a4958'];

function fmtMins(sec: number): string {
  if (sec < 60) return `${Math.max(1, Math.round(sec))} 秒`;
  return `${Math.round(sec / 60)} 分钟`;
}

export const BookShelfModal: React.FC<BookShelfModalProps> = ({
  isOpen,
  books,
  progressMap,
  storageStats,
  isSeated,
  onSelectBookToRead,
  onImportBook,
  onDeleteBook,
  onClose
}) => {
  const [tab, setTab] = useState<'shelf' | 'import'>('shelf');
  const [importMode, setImportMode] = useState<'text' | 'image-book'>('text');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [coverColor, setCoverColor] = useState(COVER_PALETTES[0]);
  const [textFile, setTextFile] = useState<File | null>(null);
  const [wallpaperFiles, setWallpaperFiles] = useState<File[]>([]);
  const [compressWallpapers, setCompressWallpapers] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Resolve either local-disk URL or IndexedDB Blob objectURL
  const { coverUrls, blobUrlsToRevoke } = useMemo(() => {
    const map = new Map<string, string>();
    const toRevoke: string[] = [];
    for (const book of books) {
      const wp = book.wallpapers[0];
      if (!wp) continue;
      if (wp.url) {
        map.set(book.id, wp.url);
      } else if (wp.blob) {
        const objUrl = URL.createObjectURL(wp.blob);
        map.set(book.id, objUrl);
        toRevoke.push(objUrl);
      }
    }
    return { coverUrls: map, blobUrlsToRevoke: toRevoke };
  }, [books]);

  useEffect(() => {
    return () => {
      for (const url of blobUrlsToRevoke) {
        URL.revokeObjectURL(url);
      }
    };
  }, [blobUrlsToRevoke]);

  if (!isOpen) return null;

  const isDisk = storageStats.backend === 'local-disk';

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importMode === 'text' && !textFile) {
      setImportFeedback('请先选择要导入的书籍文本文件（.txt 或 .md）');
      return;
    }
    if (importMode === 'image-book' && wallpaperFiles.length === 0) {
      setImportFeedback('纯图集/壁纸书至少需要导入 1 张壁纸图片');
      return;
    }

    setImporting(true);
    setImportFeedback(null);
    try {
      const finalTitle =
        title.trim() ||
        textFile?.name.replace(/\.(txt|md)$/i, '') ||
        `个人导入画册 · ${new Date().toLocaleTimeString().slice(0, 5)}`;
      const finalAuthor = author.trim() || '本地导入';

      let chapters = [
        {
          title: `${finalTitle} · 壁纸画册导览`,
          content: '本书为多张壁纸画册模式，点击「壁纸画廊」即可全屏翻阅每张书籍壁纸，并在右侧记录读书笔记。'
        }
      ];
      if (importMode === 'text' && textFile) {
        const rawText = await decodeSmartText(textFile);
        chapters = splitTextIntoChapters(rawText, finalTitle);
      }

      const wallpapers: BookWallpaper[] = [];
      let origWpBytes = 0;
      let savedWpBytes = 0;

      for (let i = 0; i < wallpaperFiles.length; i++) {
        const role: BookWallpaper['role'] =
          importMode === 'image-book'
            ? i === 0
              ? 'cover'
              : 'page'
            : i === 0
              ? 'cover'
              : i === 1
                ? 'backdrop'
                : 'page';
        const res = await processWallpaperFile(wallpaperFiles[i], i, compressWallpapers, role);
        wallpapers.push(res.wallpaper);
        origWpBytes += res.originalBytes;
        savedWpBytes += res.wallpaper.sizeBytes;
      }

      const textBytes = chapters.reduce((acc, c) => acc + c.title.length * 2 + c.content.length * 2, 0);
      const book: BookRecord = {
        id: `book-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: finalTitle,
        author: finalAuthor,
        coverColor,
        sourceType: importMode === 'text' ? 'text' : 'image-book',
        chapters,
        wallpapers,
        totalBytes: textBytes + savedWpBytes,
        createdAt: Date.now()
      };

      await onImportBook(book);

      const savedMsg =
        compressWallpapers && origWpBytes > savedWpBytes
          ? `（壁纸压缩节省 ${formatBytes(origWpBytes - savedWpBytes)}）`
          : '';
      setImportFeedback(`导入成功！已存入本地书库 ${savedMsg}`);
      setTitle('');
      setAuthor('');
      setTextFile(null);
      setWallpaperFiles([]);
      setTab('shelf');
    } catch (err) {
      setImportFeedback(`导入失败：${err instanceof Error ? err.message : '请检查文件格式'}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={20} color="#2f5d4b" />
            <div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>本地书架、阅读进度与多壁纸导入</div>
              <div style={{ fontSize: 12, color: '#6b6052', marginTop: 2 }}>
                {isDisk
                  ? `所有书本、壁纸原图、读书笔记与进度均保存在你本地磁盘（${storageStats.vaultPath}），不上传云端`
                  : '所有书本、壁纸、读书笔记与进度均保存在你当前设备的浏览器本地库（IndexedDB），不上传云端'}
              </div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={styles.topStrip}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              style={{ ...styles.tabBtn, ...(tab === 'shelf' ? styles.tabBtnActive : {}) }}
              onClick={() => setTab('shelf')}
            >
              <BookOpen size={15} /> 我的本地书架（{books.length} 本）
            </button>
            <button
              style={{ ...styles.tabBtn, ...(tab === 'import' ? styles.tabBtnActive : {}) }}
              onClick={() => setTab('import')}
            >
              <Plus size={15} /> 导入本地书籍 / 壁纸
            </button>
          </div>

          <div style={styles.storagePill}>
            <HardDrive size={14} color="#2f5d4b" />
            <span>
              <strong>{isDisk ? '本地硬盘模式' : '浏览器本地库'}</strong> · {storageStats.bookCount} 本 /{' '}
              {storageStats.wallpaperCount} 张壁纸 · 占 <strong>{formatBytes(storageStats.booksBytes)}</strong>
            </span>
          </div>
        </div>

        <div style={styles.body} className="reader-scroll">
          {tab === 'shelf' ? (
            <div style={styles.bookGrid}>
              {books.map((book) => {
                const coverUrl = coverUrls.get(book.id);
                const prog = progressMap[book.id];
                const chapterPct = prog
                  ? Math.round(((prog.chapterIndex + 1) / Math.max(1, book.chapters.length)) * 100)
                  : 0;
                return (
                  <div key={book.id} style={styles.bookCard}>
                    <div
                      style={{
                        ...styles.bookCover,
                        background: coverUrl
                          ? `url(${coverUrl}) center/cover no-repeat`
                          : `linear-gradient(135deg, ${book.coverColor}, #1e2925)`
                      }}
                    >
                      <span style={styles.wpCountBadge}>
                        <ImageIcon size={12} /> {book.wallpapers.length} 张壁纸
                      </span>
                    </div>
                    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{book.title}</div>
                      <div style={{ fontSize: 12, color: '#6c6154', marginTop: 4 }}>
                        {book.author} · {book.chapters.length} 章节 · {formatBytes(book.totalBytes)}
                      </div>

                      {prog ? (
                        <div style={styles.progPill}>
                          <Clock size={12} color="#2f5d4b" />
                          <span>
                            续读第 {prog.chapterIndex + 1}/{book.chapters.length} 节（{chapterPct}%）· 已读{' '}
                            {fmtMins(prog.totalReadingSeconds)}
                          </span>
                        </div>
                      ) : (
                        <div style={{ fontSize: 11.5, color: '#8a7e70', marginTop: 8 }}>尚未开始阅读</div>
                      )}

                      <div style={{ marginTop: 'auto', paddingTop: 12, display: 'flex', gap: 8 }}>
                        <button style={styles.readBtn} onClick={() => onSelectBookToRead(book)}>
                          {isSeated
                            ? prog
                              ? '继续本地阅读'
                              : '在当前座位打开'
                            : prog
                              ? '自动找空座续读'
                              : '自动找空座并阅读'}
                        </button>
                        {book.sourceType !== 'sample' && (
                          <button
                            style={styles.deleteBtn}
                            title="从本地删除"
                            onClick={() => void onDeleteBook(book.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleImportSubmit} style={styles.importForm}>
              <div style={styles.modeRow}>
                <button
                  type="button"
                  style={{
                    ...styles.modeCard,
                    ...(importMode === 'text' ? styles.modeCardActive : {})
                  }}
                  onClick={() => setImportMode('text')}
                >
                  <FileText size={18} color="#2f5d4b" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>文本书籍 + 多张氛围壁纸</div>
                    <div style={{ fontSize: 11.5, color: '#6c6154' }}>
                      导入 .txt / .md（兼容 UTF-8 / GBK）并附带封面与背景壁纸
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  style={{
                    ...styles.modeCard,
                    ...(importMode === 'image-book' ? styles.modeCardActive : {})
                  }}
                  onClick={() => setImportMode('image-book')}
                >
                  <ImageIcon size={18} color="#2f5d4b" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>多图画册 / 壁纸书包</div>
                    <div style={{ fontSize: 11.5, color: '#6c6154' }}>
                      直接导入多张 PNG / JPG / WebP 壁纸作为整本书的插画页面翻阅
                    </div>
                  </div>
                </button>
              </div>

              <div style={styles.formGrid}>
                <div>
                  <label style={styles.label}>书名（留空自动取文件名）</label>
                  <input
                    style={styles.input}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：海边的卡夫卡 / 个人摄影集"
                  />
                </div>
                <div>
                  <label style={styles.label}>作者 / 来源</label>
                  <input
                    style={styles.input}
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="例如：村上春树"
                  />
                </div>
              </div>

              {importMode === 'text' && (
                <div style={styles.uploadBox}>
                  <label style={styles.label}>1. 选择书籍文本文件（.txt / .md）</label>
                  <input
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    onChange={(e) => setTextFile(e.target.files?.[0] ?? null)}
                  />
                  {textFile && (
                    <div style={{ fontSize: 12, color: '#2f5d4b', marginTop: 6 }}>
                      已选：{textFile.name}（{formatBytes(textFile.size)}）
                    </div>
                  )}
                </div>
              )}

              <div style={styles.uploadBox}>
                <label style={styles.label}>
                  {importMode === 'text'
                    ? '2. 添加本书的多张壁纸（封面 / 阅读背景 / 插图，支持多选）'
                    : '选择壁纸画册图片（支持一次多选多张 PNG / JPG / WebP）'}
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setWallpaperFiles(Array.from(e.target.files ?? []))}
                />
                {wallpaperFiles.length > 0 && (
                  <div style={{ fontSize: 12, color: '#2f5d4b', marginTop: 6 }}>
                    已选 {wallpaperFiles.length} 张壁纸 · 原始总大小{' '}
                    {formatBytes(wallpaperFiles.reduce((s, f) => s + f.size, 0))}
                  </div>
                )}
              </div>

              <div style={styles.optionsRow}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={compressWallpapers}
                    onChange={(e) => setCompressWallpapers(e.target.checked)}
                  />
                  <span>
                    <strong>开启壁纸智能压缩（WebP ≤1600px）</strong>：本地存储多壁纸书籍更省空间
                  </span>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ fontSize: 12, color: '#6c6154' }}>3D 书封色调</span>
                  {COVER_PALETTES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setCoverColor(c)}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        background: c,
                        border: 'none',
                        cursor: 'pointer',
                        outline: coverColor === c ? '2.5px solid #2f5d4b' : 'none',
                        outlineOffset: 2
                      }}
                    />
                  ))}
                </div>
              </div>

              {importFeedback && <div style={styles.feedback}>{importFeedback}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" style={styles.cancelBtn} onClick={() => setTab('shelf')}>
                  返回书架
                </button>
                <button type="submit" style={styles.submitBtn} disabled={importing}>
                  <Upload size={15} /> {importing ? '正在写入本地存储...' : '确认导入到本地端'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    background: 'rgba(20, 18, 15, 0.5)',
    backdropFilter: 'blur(6px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  modal: {
    width: 'min(960px, 100%)',
    maxHeight: '90vh',
    background: '#faf6ee',
    borderRadius: 20,
    border: '1px solid rgba(110, 88, 62, 0.25)',
    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  header: {
    padding: '16px 22px',
    borderBottom: '1px solid rgba(110, 88, 62, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    border: '1px solid rgba(0,0,0,0.1)',
    background: '#fff',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  topStrip: {
    padding: '12px 22px',
    background: '#f3ede1',
    borderBottom: '1px solid rgba(110, 88, 62, 0.12)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10
  },
  tabBtn: {
    padding: '8px 14px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.22)',
    background: '#fff',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  tabBtnActive: {
    background: '#2f5d4b',
    color: '#fff',
    borderColor: '#2f5d4b'
  },
  storagePill: {
    padding: '6px 12px',
    borderRadius: 999,
    background: 'rgba(47, 93, 75, 0.08)',
    border: '1px solid rgba(47, 93, 75, 0.2)',
    fontSize: 12,
    color: '#2c4238',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  body: {
    padding: 22,
    overflowY: 'auto',
    flex: 1
  },
  bookGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
    gap: 16
  },
  bookCard: {
    background: '#fffcf7',
    borderRadius: 14,
    border: '1px solid rgba(110, 88, 62, 0.16)',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 6px 18px rgba(45, 36, 24, 0.06)'
  },
  bookCover: {
    height: 128,
    position: 'relative',
    padding: 10,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'flex-end'
  },
  wpCountBadge: {
    background: 'rgba(20, 22, 20, 0.72)',
    color: '#fff',
    fontSize: 11.5,
    padding: '4px 9px',
    borderRadius: 999,
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  progPill: {
    marginTop: 8,
    padding: '5px 8px',
    borderRadius: 8,
    background: '#edf6f1',
    fontSize: 11.5,
    color: '#234a3a',
    display: 'flex',
    alignItems: 'center',
    gap: 5
  },
  readBtn: {
    flex: 1,
    padding: '8px 12px',
    borderRadius: 9,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer'
  },
  deleteBtn: {
    width: 34,
    borderRadius: 9,
    border: '1px solid rgba(185, 56, 56, 0.25)',
    background: '#fff5f5',
    color: '#b43737',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  importForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: 16
  },
  modeRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 12
  },
  modeCard: {
    textAlign: 'left',
    padding: 14,
    borderRadius: 12,
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#fff',
    cursor: 'pointer',
    display: 'flex',
    gap: 10,
    alignItems: 'flex-start'
  },
  modeCardActive: {
    borderColor: '#2f5d4b',
    background: '#eaf3ef',
    boxShadow: 'inset 0 0 0 1px #2f5d4b'
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 14
  },
  label: {
    display: 'block',
    fontSize: 12.5,
    fontWeight: 600,
    color: '#4e4338',
    marginBottom: 6
  },
  input: {
    width: '100%',
    padding: '9px 12px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.28)',
    background: '#fff',
    fontSize: 13.5,
    outline: 'none'
  },
  uploadBox: {
    padding: 14,
    borderRadius: 12,
    border: '1px dashed rgba(47, 93, 75, 0.45)',
    background: '#fffdf9'
  },
  optionsRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    padding: '10px 14px',
    borderRadius: 12,
    background: '#f4eee3'
  },
  feedback: {
    padding: '10px 14px',
    borderRadius: 10,
    background: '#e5f2ec',
    color: '#204a38',
    fontSize: 13,
    fontWeight: 600
  },
  cancelBtn: {
    padding: '9px 16px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.24)',
    background: '#fff',
    fontSize: 13,
    cursor: 'pointer'
  },
  submitBtn: {
    padding: '9px 18px',
    borderRadius: 10,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13.5,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 7
  }
};
