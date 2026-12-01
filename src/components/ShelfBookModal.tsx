import React, { useState } from 'react';
import { BookOpen, Compass, FolderPlus, RotateCcw, Search, X } from 'lucide-react';
import { LIBRARY_BAY_LAYOUTS } from '../data/presets';
import type { OnlineLibraryBook } from '../network/onlineLibrary';
import { computeBookThicknessFromBytes } from '../scene/roomBuilder';
import type { BookRecord, ShelfBookHitInfo } from '../types/room';

interface ShelfBookModalProps {
  book: ShelfBookHitInfo | null;
  localMatch: BookRecord | null;
  onlineBook: OnlineLibraryBook | null;
  onlineAvailable: boolean;
  onLocateBay: (bayId: string, faceIdx: number) => void;
  onReadLocal: (book: BookRecord) => void;
  onOpenLocalShelf: () => void;
  onOpenCatalog: () => void;
  onBorrowOnline?: (book: OnlineLibraryBook) => Promise<void>;
  onReturnOnline?: (book: OnlineLibraryBook) => Promise<void>;
  onReadOnline?: (book: OnlineLibraryBook) => Promise<void>;
  onClose: () => void;
}

export const ShelfBookModal: React.FC<ShelfBookModalProps> = ({
  book,
  localMatch,
  onlineBook,
  onlineAvailable,
  onLocateBay,
  onReadLocal,
  onOpenLocalShelf,
  onOpenCatalog,
  onBorrowOnline,
  onReturnOnline,
  onReadOnline,
  onClose
}) => {
  const [busy, setBusy] = useState(false);

  if (!book) return null;

  const bay = LIBRARY_BAY_LAYOUTS.find((b) => b.id === book.bayId);
  const estCm = (computeBookThicknessFromBytes(book.sourceBytes) * 100).toFixed(1);
  const sizeLabel =
    book.sourceBytes >= 1024 * 1024
      ? `${(book.sourceBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(book.sourceBytes / 1024))} KB`;

  const status = onlineBook?.status ?? book.status;
  const isMine = onlineBook?.mine ?? book.mine;
  const borrowedBy = onlineBook?.borrowed_by ?? book.borrowedBy;
  const secondsLeft = onlineBook?.seconds_left ?? book.secondsLeft;

  const formatLeft = (sec?: number | null) => {
    if (sec == null) return '';
    if (sec <= 0) return '已到期';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m >= 1 ? `剩 ${m} 分 ${s < 10 ? '0' : ''}${s} 秒` : `剩 ${s} 秒`;
  };

  const runAction = async (fn?: () => Promise<void>) => {
    if (!fn || busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.card} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <div style={styles.callBadge}>{book.callNumber}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={styles.title}>
              {book.titleZh && book.titleZh !== book.titleOriginal
                ? `${book.titleZh} · ${book.titleOriginal}`
                : book.titleOriginal}
            </div>
            <div style={styles.author}>
              作者：{book.authorZh || book.authorOriginal}
              {book.authorOriginal && book.authorZh && book.authorZh !== book.authorOriginal
                ? `（${book.authorOriginal}）`
                : ''}
            </div>
          </div>
          <button type="button" style={styles.closeBtn} onClick={onClose} title="关闭">
            <X size={17} />
          </button>
        </div>

        <div style={styles.body}>
          <div style={styles.metaGrid}>
            <div style={styles.metaPill}>
              书架区：{book.bayId}（{bay?.countryZh ?? book.countryZh}）
            </div>
            <div style={styles.metaPill}>
              架层位置：第 {book.tier} 层 · 第 {book.compartment} 栏 · {book.faceIdx === 1 ? '背面' : '正面'}
            </div>
            <div style={styles.metaPill}>
              原书体量：{sizeLabel} · 3D 书脊厚 {estCm} cm
            </div>
            <div style={styles.metaPill}>{book.publicDomainNote}</div>
          </div>

          {onlineAvailable && onlineBook && (
            <div
              style={{
                ...styles.statusBanner,
                background: isMine ? '#fef5db' : status === 'borrowed' ? '#fdecea' : '#eaf5ef',
                borderColor: isMine ? '#d4a644' : status === 'borrowed' ? '#e3968f' : '#73af8e',
                color: isMine ? '#6e4e08' : status === 'borrowed' ? '#85221b' : '#1b4b34'
              }}
            >
              {isMine
                ? `你已借阅此书 · ${formatLeft(secondsLeft)}（到期自动归还）`
                : status === 'borrowed'
                  ? `当前已由「${borrowedBy || '其他读者'}」借出`
                  : '在架可借阅（借期 1 小时，支持在线阅读正文）'}
            </div>
          )}

          <div style={styles.actions}>
            {localMatch && (
              <button
                type="button"
                style={styles.primaryBtn}
                onClick={() => {
                  onClose();
                  onReadLocal(localMatch);
                }}
              >
                <BookOpen size={15} /> 在阅览室打开阅读
              </button>
            )}

            {onlineAvailable && onlineBook && status === 'available' && onBorrowOnline && (
              <button
                type="button"
                disabled={busy}
                style={styles.primaryBtn}
                onClick={() => void runAction(() => onBorrowOnline(onlineBook))}
              >
                <BookOpen size={15} /> {busy ? '办理借阅中...' : '借阅并阅读（1小时）'}
              </button>
            )}

            {onlineAvailable && onlineBook && isMine && onReadOnline && (
              <button
                type="button"
                disabled={busy}
                style={styles.primaryBtn}
                onClick={() =>
                  void runAction(async () => {
                    onClose();
                    await onReadOnline(onlineBook);
                  })
                }
              >
                <BookOpen size={15} /> {busy ? '载入正文中...' : '打开正文阅读'}
              </button>
            )}

            {onlineAvailable && onlineBook && isMine && onReturnOnline && (
              <button
                type="button"
                disabled={busy}
                style={styles.secondaryBtn}
                onClick={() => void runAction(() => onReturnOnline(onlineBook))}
              >
                <RotateCcw size={14} /> 归还书架
              </button>
            )}

            <button
              type="button"
              style={styles.secondaryBtn}
              onClick={() => {
                onClose();
                onLocateBay(book.bayId, book.faceIdx);
              }}
            >
              <Compass size={14} /> 走近该书架
            </button>

            {!localMatch && !onlineBook && (
              <button
                type="button"
                style={styles.secondaryBtn}
                onClick={() => {
                  onClose();
                  onOpenLocalShelf();
                }}
              >
                <FolderPlus size={14} /> 从本地书架导入 TXT 阅读
              </button>
            )}

            <button
              type="button"
              style={styles.secondaryBtn}
              onClick={() => {
                onClose();
                onOpenCatalog();
              }}
            >
              <Search size={14} /> 打开查书终端
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 66,
    background: 'rgba(13, 25, 20, 0.45)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  card: {
    width: 'min(540px, 100%)',
    background: '#f8f4eb',
    borderRadius: 18,
    border: '1px solid rgba(47, 93, 75, 0.28)',
    boxShadow: '0 22px 58px rgba(10, 22, 17, 0.34)',
    overflow: 'hidden',
    color: '#1f2823'
  },
  header: {
    padding: '15px 18px',
    background: 'linear-gradient(135deg, #1b382d 0%, #274d3e 100%)',
    color: '#fbf5e8',
    display: 'flex',
    alignItems: 'center',
    gap: 12
  },
  callBadge: {
    padding: '6px 10px',
    borderRadius: 9,
    background: 'rgba(218, 182, 114, 0.22)',
    border: '1px solid #d4b06a',
    color: '#fae6b5',
    fontFamily: 'ui-monospace, Consolas, monospace',
    fontWeight: 800,
    fontSize: 13.5,
    flexShrink: 0
  },
  title: {
    fontSize: 16,
    fontWeight: 700,
    lineHeight: 1.3
  },
  author: {
    fontSize: 12.5,
    color: 'rgba(248, 240, 224, 0.82)',
    marginTop: 2
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    border: '1px solid rgba(255, 255, 255, 0.22)',
    background: 'rgba(255, 255, 255, 0.1)',
    color: '#fbf5e8',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  body: {
    padding: '16px 18px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12
  },
  metaGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 7
  },
  metaPill: {
    fontSize: 12,
    padding: '4px 9px',
    borderRadius: 8,
    background: '#efe9dc',
    color: '#3f372d',
    fontWeight: 600
  },
  statusBanner: {
    padding: '9px 12px',
    borderRadius: 10,
    border: '1px solid',
    fontSize: 12.5,
    fontWeight: 700
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2
  },
  primaryBtn: {
    padding: '9px 14px',
    borderRadius: 10,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  secondaryBtn: {
    padding: '8px 12px',
    borderRadius: 10,
    border: '1px solid rgba(47, 93, 75, 0.28)',
    background: '#ffffff',
    color: '#22382e',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  }
};
