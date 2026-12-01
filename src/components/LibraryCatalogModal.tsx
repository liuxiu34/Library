import React, { useMemo, useState } from 'react';
import { BookMarked, BookOpen, Compass, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import {
  CLC_CATEGORIES,
  INITIAL_CATALOG_BOOKS,
  type CatalogBookEntry
} from '../data/catalog';
import { LIBRARY_BAY_LAYOUTS } from '../data/presets';
import type { OnlineLibraryBook } from '../network/onlineLibrary';
import { computeBookThicknessFromBytes } from '../scene/roomBuilder';
import type { BookRecord } from '../types/room';

interface LibraryCatalogModalProps {
  isOpen: boolean;
  highlightedBayId: string | null;
  localBooks?: BookRecord[];
  onlineAvailable?: boolean;
  onlineBooks?: OnlineLibraryBook[];
  onLocateShelf: (entry: CatalogBookEntry) => void;
  onReadLocalBook?: (book: BookRecord) => void;
  onBorrowOnlineBook?: (book: OnlineLibraryBook) => Promise<void>;
  onReturnOnlineBook?: (book: OnlineLibraryBook) => Promise<void>;
  onReadOnlineBook?: (book: OnlineLibraryBook) => Promise<void>;
  onClose: () => void;
}

const COUNTRY_TABS = [
  '全部国家',
  '中国',
  '英国',
  '法国',
  '美国',
  '日本',
  '德语区',
  '俄国',
  '古希腊罗马与世界'
];

function matchLocalBook(entry: CatalogBookEntry, localBooks: BookRecord[]): BookRecord | null {
  const t1 = entry.titleZh.toLowerCase();
  const t2 = entry.titleOriginal.toLowerCase();
  for (const b of localBooks) {
    const bt = b.title.toLowerCase();
    if (bt === t1 || bt === t2 || bt.includes(t1) || (t2.length > 3 && bt.includes(t2))) {
      return b;
    }
  }
  return null;
}

export const LibraryCatalogModal: React.FC<LibraryCatalogModalProps> = ({
  isOpen,
  highlightedBayId,
  localBooks = [],
  onlineAvailable = false,
  onlineBooks = [],
  onLocateShelf,
  onReadLocalBook,
  onBorrowOnlineBook,
  onReturnOnlineBook,
  onReadOnlineBook,
  onClose
}) => {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [activeCountry, setActiveCountry] = useState<string>('全部国家');
  const [activeTab, setActiveTab] = useState<'shelf' | 'online'>('shelf');
  const [busyId, setBusyId] = useState<number | null>(null);

  const bayById = useMemo(() => {
    const map = new Map<string, (typeof LIBRARY_BAY_LAYOUTS)[number]>();
    for (const bay of LIBRARY_BAY_LAYOUTS) map.set(bay.id, bay);
    return map;
  }, []);

  const onlineCountryList = useMemo(() => {
    const set = new Set<string>();
    for (const b of onlineBooks) {
      if (b.country) set.add(b.country);
    }
    return ['全部国家', ...Array.from(set).sort()];
  }, [onlineBooks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INITIAL_CATALOG_BOOKS.filter((item) => {
      if (activeCategory !== 'ALL' && item.categoryCode !== activeCategory) return false;
      if (activeCountry !== '全部国家' && item.countryZh !== activeCountry) return false;
      if (!q) return true;
      return (
        item.callNumber.toLowerCase().includes(q) ||
        item.titleOriginal.toLowerCase().includes(q) ||
        item.titleZh.toLowerCase().includes(q) ||
        item.authorOriginal.toLowerCase().includes(q) ||
        item.authorZh.toLowerCase().includes(q) ||
        item.countryZh.toLowerCase().includes(q) ||
        item.bayId.toLowerCase().includes(q)
      );
    });
  }, [query, activeCategory, activeCountry]);

  const filteredOnline = useMemo(() => {
    if (!onlineAvailable) return [];
    const q = query.trim().toLowerCase();
    return onlineBooks.filter((b) => {
      if (activeCountry !== '全部国家' && b.country !== activeCountry) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.alt_title && b.alt_title.toLowerCase().includes(q)) ||
        b.author.toLowerCase().includes(q) ||
        b.country.toLowerCase().includes(q) ||
        (b.call_number && b.call_number.toLowerCase().includes(q))
      );
    });
  }, [onlineAvailable, onlineBooks, query, activeCountry]);

  if (!isOpen) return null;

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Terminal Header */}
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div style={styles.iconBadge}>
              <BookMarked size={19} color="#fbf4e2" />
            </div>
            <div>
              <div style={styles.title}>静阅云馆 · 接待台馆藏数字检索终端</div>
              <div style={styles.subtitle}>
                支持英文原文名 / 中文对应名 / 作者 / 中图法索书号检索（无前导零 · 如 I561.1、T1.1），查询结果直接对应书架底层架签
              </div>
            </div>
          </div>

          <button type="button" style={styles.closeBtn} onClick={onClose} title="关闭检索终端">
            <X size={18} />
          </button>
        </div>

        {/* Visual GUI Search Box & Pipeline Status */}
        <div style={styles.searchSection}>
          <div style={styles.searchWrap}>
            <Search size={18} color="#58665f" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="输入书名（如 Hamlet / 哈姆雷特 / 悲惨世界）、作者（如 Shakespeare / 鲁迅）或索书号（I561.1 / T1.1）..."
              style={styles.searchInput}
              autoFocus
            />
            {query && (
              <button type="button" style={styles.clearInputBtn} onClick={() => setQuery('')}>
                清空
              </button>
            )}
          </div>

          <div style={styles.formulaNote}>
            <Sparkles size={14} color="#2f5d4b" />
            <span>
              {onlineAvailable
                ? `已接入在线公版书库（共 ${onlineBooks.length} 册）：3D 书架书脊已同步展示实名藏书，支持在线借阅、归还与阅读`
                : '3D 书架书脊已映射实名经典馆藏，书脊厚度按原著文本字节数自动计算；支持走近查看或匹配本地书籍直接阅读'}
            </span>
          </div>

          {onlineAvailable && (
            <div style={{ ...styles.chipRow, marginTop: 10 }}>
              <button
                type="button"
                style={activeTab === 'online' ? styles.chipActive : styles.chip}
                onClick={() => {
                  setActiveTab('online');
                  setActiveCountry('全部国家');
                }}
              >
                全馆在线书库（{onlineBooks.length} 册）
              </button>
              <button
                type="button"
                style={activeTab === 'shelf' ? styles.chipActive : styles.chip}
                onClick={() => {
                  setActiveTab('shelf');
                  setActiveCountry('全部国家');
                }}
              >
                3D 实体架位精选（{INITIAL_CATALOG_BOOKS.length} 册）
              </button>
            </div>
          )}
        </div>

        {/* Category (CLC) & Country Filter Chips */}
        <div style={styles.filterGroup}>
          {(!onlineAvailable || activeTab === 'shelf') && (
            <div style={styles.chipRow}>
              <button
                type="button"
                style={activeCategory === 'ALL' ? styles.chipActive : styles.chip}
                onClick={() => setActiveCategory('ALL')}
              >
                全部大类
              </button>
              {CLC_CATEGORIES.map((cat) => (
                <button
                  key={cat.code}
                  type="button"
                  title={cat.desc}
                  style={activeCategory === cat.code ? styles.chipActive : styles.chip}
                  onClick={() => setActiveCategory(cat.code)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}

          <div style={styles.chipRow}>
            {(onlineAvailable && activeTab === 'online' ? onlineCountryList : COUNTRY_TABS).map((country) => (
              <button
                key={country}
                type="button"
                style={activeCountry === country ? styles.subChipActive : styles.subChip}
                onClick={() => setActiveCountry(country)}
              >
                {country}
              </button>
            ))}
          </div>
        </div>

        {/* Search Results Grid */}
        <div style={styles.resultHeader}>
          <span>
            匹配馆藏条目：
            <b>{onlineAvailable && activeTab === 'online' ? filteredOnline.length : filtered.length}</b> 册
            {onlineAvailable && activeTab === 'online'
              ? '（在线服务端书库 · 支持借阅 1 小时）'
              : '（索书号与 3D 书架书脊及架签一一对应）'}
          </span>
          {highlightedBayId && (
            <span style={{ color: '#b45309', fontWeight: 600 }}>
              当前 3D 馆内地面高亮导引架位：{highlightedBayId}
            </span>
          )}
        </div>

        <div style={styles.list}>
          {onlineAvailable && activeTab === 'online' ? (
            filteredOnline.length === 0 ? (
              <div style={styles.emptyBox}>未找到匹配的在线藏书条目，可更换关键词或国家筛选。</div>
            ) : (
              filteredOnline.slice(0, 180).map((ob) => {
                const estCm = (computeBookThicknessFromBytes(ob.bytes) * 100).toFixed(1);
                return (
                  <div key={ob.id} style={styles.card}>
                    <div style={styles.callBadgeCol}>
                      <div style={styles.callBadge}>{ob.call_number || `#${ob.id}`}</div>
                      <div style={styles.countryTag}>{ob.country}</div>
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={styles.bookTitles}>
                        <span style={styles.titleMain}>{ob.title}</span>
                        {ob.alt_title && <span style={styles.titleZh}>/ {ob.alt_title}</span>}
                      </div>
                      <div style={styles.authorLine}>
                        作者：{ob.author}
                        <span style={styles.sep}>·</span>
                        原文约 {(ob.bytes / 1024).toFixed(0)} KB（3D 书厚 {estCm} cm）
                      </div>
                      <div style={styles.shelfLocLine}>
                        {ob.shelf_bay ? (
                          <span style={styles.platePill}>
                            在架槽位：{ob.shelf_bay} · 第 {ob.shelf_tier} 层第 {ob.shelf_compartment} 栏
                          </span>
                        ) : (
                          <span style={styles.locPill}>在线库典藏</span>
                        )}
                        <span style={styles.locPill}>
                          {ob.mine
                            ? '我已借阅'
                            : ob.status === 'borrowed'
                              ? `已借出 · ${ob.borrowed_by || ''}`
                              : '可借阅'}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      {ob.status === 'available' && onBorrowOnlineBook && (
                        <button
                          type="button"
                          disabled={busyId === ob.id}
                          style={styles.goBtn}
                          onClick={async () => {
                            setBusyId(ob.id);
                            try {
                              await onBorrowOnlineBook(ob);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          <BookOpen size={14} /> 借阅
                        </button>
                      )}
                      {ob.mine && onReadOnlineBook && (
                        <button
                          type="button"
                          disabled={busyId === ob.id}
                          style={styles.goBtn}
                          onClick={async () => {
                            setBusyId(ob.id);
                            try {
                              await onReadOnlineBook(ob);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          <BookOpen size={14} /> 阅读
                        </button>
                      )}
                      {ob.mine && onReturnOnlineBook && (
                        <button
                          type="button"
                          disabled={busyId === ob.id}
                          style={{ ...styles.goBtn, background: '#6a5b48' }}
                          onClick={async () => {
                            setBusyId(ob.id);
                            try {
                              await onReturnOnlineBook(ob);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          <RotateCcw size={14} /> 归还
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : filtered.length === 0 ? (
            <div style={styles.emptyBox}>
              未找到匹配「{query}」的馆藏条目，可尝试输入作者中文/英文名、索书号前缀（如 <code>I561</code> / <code>T1</code>）或切换分类。
            </div>
          ) : (
            filtered.map((item) => {
              const bay = bayById.get(item.bayId);
              const estCm = (computeBookThicknessFromBytes(item.sourceBytes) * 100).toFixed(1);
              const localMatch = matchLocalBook(item, localBooks);
              const wingText =
                bay?.wing === 'west-outer'
                  ? '左外靠墙排'
                  : bay?.wing === 'west-inner'
                    ? '左内双面岛架'
                    : bay?.wing === 'east-inner'
                      ? '右内双面岛架'
                      : '右外靠墙排';

              return (
                <div key={item.id} style={styles.card}>
                  <div style={styles.callBadgeCol}>
                    <div style={styles.callBadge}>{item.callNumber}</div>
                    <div style={styles.countryTag}>{item.countryZh}</div>
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={styles.bookTitles}>
                      <span style={styles.titleMain}>{item.titleOriginal}</span>
                      {item.titleZh !== item.titleOriginal && (
                        <span style={styles.titleZh}>/ {item.titleZh}</span>
                      )}
                    </div>
                    <div style={styles.authorLine}>
                      作者：{item.authorOriginal}
                      {item.authorZh !== item.authorOriginal ? `（${item.authorZh}）` : ''}
                      <span style={styles.sep}>·</span>
                      预估原书厚度公式值：{estCm} cm（{(item.sourceBytes / 1024).toFixed(0)} KB）
                    </div>
                    <div style={styles.shelfLocLine}>
                      <span style={styles.locPill}>
                        架位：{wingText} {item.bayId}（{bay?.countryZh ?? ''}）
                      </span>
                      <span style={styles.locPill}>
                        位置：第 {item.tier} 层 · 第 {item.compartment} 栏 · {item.faceIdx === 1 ? '背面侧' : '正面主侧'}
                      </span>
                      <span style={styles.platePill}>对应架签：{item.shelfRange}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {localMatch && onReadLocalBook && (
                      <button
                        type="button"
                        style={{ ...styles.goBtn, background: '#946b32' }}
                        onClick={() => {
                          onClose();
                          onReadLocalBook(localMatch);
                        }}
                      >
                        <BookOpen size={15} /> 阅读
                      </button>
                    )}
                    <button
                      type="button"
                      style={styles.goBtn}
                      onClick={() => onLocateShelf(item)}
                    >
                      <Compass size={15} />
                      走去该书架
                    </button>
                  </div>
                </div>
              );
            })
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
    zIndex: 65,
    background: 'rgba(13, 25, 20, 0.56)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  modal: {
    width: 'min(920px, 100%)',
    maxHeight: '86vh',
    background: '#f8f4eb',
    border: '1px solid rgba(47, 93, 75, 0.24)',
    borderRadius: 20,
    boxShadow: '0 24px 64px rgba(10, 22, 17, 0.34)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    color: '#212924'
  },
  header: {
    padding: '16px 20px',
    background: 'linear-gradient(135deg, #1b382d 0%, #274d3e 100%)',
    color: '#fbf5e8',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    background: 'rgba(218, 182, 114, 0.22)',
    border: '1px solid rgba(218, 182, 114, 0.45)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  title: {
    fontSize: 16.5,
    fontWeight: 700,
    letterSpacing: '0.02em'
  },
  subtitle: {
    fontSize: 12,
    color: 'rgba(248, 240, 224, 0.82)',
    marginTop: 2
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    border: '1px solid rgba(255, 255, 255, 0.22)',
    background: 'rgba(255, 255, 255, 0.1)',
    color: '#fbf5e8',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  searchSection: {
    padding: '14px 20px 10px',
    borderBottom: '1px solid rgba(90, 74, 52, 0.12)',
    background: '#fcfaf4'
  },
  searchWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    background: '#ffffff',
    border: '1.5px solid rgba(47, 93, 75, 0.28)',
    borderRadius: 12,
    padding: '9px 13px'
  },
  searchInput: {
    flex: 1,
    border: 'none',
    outline: 'none',
    fontSize: 14,
    background: 'transparent',
    color: '#1e2722'
  },
  clearInputBtn: {
    border: 'none',
    background: '#ece6d9',
    color: '#4f483d',
    fontSize: 12,
    padding: '4px 10px',
    borderRadius: 8,
    cursor: 'pointer'
  },
  formulaNote: {
    marginTop: 8,
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontSize: 12,
    color: '#4e5b53'
  },
  filterGroup: {
    padding: '10px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    background: '#f3eee2',
    borderBottom: '1px solid rgba(90, 74, 52, 0.1)'
  },
  chipRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6
  },
  chip: {
    padding: '5px 11px',
    borderRadius: 999,
    border: '1px solid rgba(47, 93, 75, 0.22)',
    background: '#fffdf9',
    color: '#2e3e36',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  },
  chipActive: {
    padding: '5px 11px',
    borderRadius: 999,
    border: '1px solid #2f5d4b',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer'
  },
  subChip: {
    padding: '4px 10px',
    borderRadius: 8,
    border: '1px solid rgba(114, 92, 66, 0.18)',
    background: 'rgba(255, 255, 255, 0.72)',
    color: '#51473b',
    fontSize: 11.5,
    fontWeight: 600,
    cursor: 'pointer'
  },
  subChipActive: {
    padding: '4px 10px',
    borderRadius: 8,
    border: '1px solid #946b32',
    background: '#946b32',
    color: '#fff',
    fontSize: 11.5,
    fontWeight: 700,
    cursor: 'pointer'
  },
  resultHeader: {
    padding: '10px 20px 6px',
    fontSize: 12.5,
    color: '#554d42',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  list: {
    padding: '6px 20px 18px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 9
  },
  emptyBox: {
    padding: '28px 16px',
    textAlign: 'center',
    color: '#6b6257',
    fontSize: 13.5,
    background: '#fffcf5',
    borderRadius: 12,
    border: '1px dashed rgba(114, 92, 66, 0.26)'
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    padding: '11px 14px',
    background: '#ffffff',
    borderRadius: 13,
    border: '1px solid rgba(114, 92, 66, 0.16)',
    boxShadow: '0 2px 8px rgba(32, 42, 36, 0.04)'
  },
  callBadgeCol: {
    width: 96,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 4
  },
  callBadge: {
    width: '100%',
    textAlign: 'center',
    padding: '6px 8px',
    borderRadius: 9,
    background: '#1c372c',
    color: '#f7e4b4',
    fontFamily: 'ui-monospace, Consolas, "Microsoft YaHei", monospace',
    fontWeight: 800,
    fontSize: 14.5,
    letterSpacing: '0.02em',
    border: '1px solid #caa25a'
  },
  countryTag: {
    fontSize: 11,
    color: '#5c5246',
    fontWeight: 600
  },
  bookTitles: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 6
  },
  titleMain: {
    fontSize: 14.5,
    fontWeight: 700,
    color: '#1e2722'
  },
  titleZh: {
    fontSize: 13.5,
    fontWeight: 600,
    color: '#2f5d4b'
  },
  authorLine: {
    marginTop: 3,
    fontSize: 12,
    color: '#5c5347'
  },
  sep: {
    margin: '0 6px',
    opacity: 0.5
  },
  shelfLocLine: {
    marginTop: 6,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6
  },
  locPill: {
    fontSize: 11.5,
    padding: '3px 8px',
    borderRadius: 7,
    background: '#f1ede3',
    color: '#3e382f',
    fontWeight: 600
  },
  platePill: {
    fontSize: 11.5,
    padding: '3px 8px',
    borderRadius: 7,
    background: '#edf5f0',
    border: '1px solid rgba(47, 93, 75, 0.25)',
    color: '#204a38',
    fontWeight: 700
  },
  goBtn: {
    flexShrink: 0,
    padding: '8px 13px',
    borderRadius: 10,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 12.5,
    fontWeight: 700,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6
  }
};
