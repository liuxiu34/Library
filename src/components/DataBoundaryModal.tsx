import React, { useState } from 'react';
import { HardDrive, Lock, Radio, ServerOff, ShieldCheck, Wifi, X } from 'lucide-react';
import type { SyncStatus } from '../network/roomSync';
import type { PresenceMode, StorageStats } from '../types/room';

interface DataBoundaryModalProps {
  isOpen: boolean;
  presenceMode: PresenceMode;
  syncStatus: SyncStatus;
  wsUrl: string;
  storageStats: StorageStats;
  lastPacket: Record<string, unknown> | null;
  onApplyMode: (mode: PresenceMode, wsUrl: string) => void;
  onClose: () => void;
}

export const DataBoundaryModal: React.FC<DataBoundaryModalProps> = ({
  isOpen,
  presenceMode,
  syncStatus,
  wsUrl,
  storageStats,
  lastPacket,
  onApplyMode,
  onClose
}) => {
  const [draftUrl, setDraftUrl] = useState(wsUrl);

  if (!isOpen) return null;

  const isDisk = storageStats.backend === 'local-disk';

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <ShieldCheck size={20} color="#2f5d4b" />
            <div>
              <div style={{ fontSize: 16.5, fontWeight: 700 }}>
                本地内核 × 在线表象（数据边界与联机设置）
              </div>
              <div style={{ fontSize: 12, color: '#6b6052', marginTop: 2 }}>
                书本、壁纸、笔记、阅读进度 100% 留在你本地；「在线」仅同步轻量的 3D 空间座位与动作状态
              </div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div style={styles.body} className="reader-scroll">
          {/* 1. Running Mode Switch */}
          <div style={styles.modeGrid}>
            <button
              style={{
                ...styles.modeCard,
                ...(presenceMode === 'offline-local' ? styles.modeCardActive : {})
              }}
              onClick={() => onApplyMode('offline-local', draftUrl)}
            >
              <div style={styles.modeTitle}>
                <ServerOff size={17} color="#2f5d4b" /> 本地客户端 · 纯离线模式
              </div>
              <div style={styles.modeDesc}>
                完全断开网络同步（0 发包），专注单机阅读与记笔记，所有资源从本地读取。
              </div>
            </button>

            <button
              style={{
                ...styles.modeCard,
                ...(presenceMode === 'online-presence' ? styles.modeCardActive : {})
              }}
              onClick={() => onApplyMode('online-presence', draftUrl)}
            >
              <div style={styles.modeTitle}>
                <Wifi size={17} color="#2f5d4b" /> 在线共读表象 · 本地数据内核
              </div>
              <div style={styles.modeDesc}>
                连接在线房间看同馆书友；但书籍、壁纸、笔记、进度依然只存在你本地端，绝不上传云端。
              </div>
            </button>
          </div>

          {/* 2. Online Room Relay Address */}
          <div style={styles.card}>
            <div style={styles.cardTitle}>
              <Radio size={15} color="#2f5d4b" /> 在线房间中继地址（仅用于空间状态表象同步）
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="ws://127.0.0.1:4173/ws 或 wss://your-room-server/ws"
                style={styles.input}
              />
              <button
                style={styles.applyBtn}
                onClick={() => onApplyMode('online-presence', draftUrl)}
              >
                连接此房间
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#6b6052', marginTop: 6 }}>
              当前同步状态：
              <strong>
                {syncStatus === 'offline'
                  ? '已离线（仅本地运行）'
                  : syncStatus === 'ws-online'
                    ? '已连接在线房间（WebSocket 实时同步）'
                    : syncStatus === 'local-broadcast'
                      ? '本地多标签页广播模式（未连外部服务端）'
                      : '连接中...'}
              </strong>
            </div>
          </div>

          {/* 3. Data Boundary Comparison */}
          <div style={styles.boundaryGrid}>
            <div style={styles.localBox}>
              <div style={styles.boxHead}>
                <HardDrive size={15} color="#1f5a44" />
                <span>完全保存在本地端（0 上传）</span>
              </div>
              <div style={styles.storageTag}>
                当前本地后端：{isDisk ? `本地硬盘目录（${storageStats.vaultPath}）` : '浏览器独立库（IndexedDB）'}
              </div>
              <ul style={styles.ul}>
                <li>导入的书籍正文（{storageStats.bookCount} 本）</li>
                <li>高清封面与阅读壁纸原图（{storageStats.wallpaperCount} 张）</li>
                <li>每本书的读书笔记与摘录（支持导出 Markdown）</li>
                <li>每本书的精确阅读进度与累计阅读时长</li>
                <li>角色外观配置与本地偏好</li>
              </ul>
            </div>

            <div style={styles.netBox}>
              <div style={styles.boxHead}>
                <Lock size={15} color="#925418" />
                <span>在线时仅广播以下轻量表象 JSON</span>
              </div>
              <pre style={styles.pre}>
                {presenceMode === 'offline-local'
                  ? '// 当前处于离线本地模式：无任何数据对外发送'
                  : JSON.stringify(
                      lastPacket ?? {
                        type: 'update',
                        state: {
                          id: 'reader-xxx',
                          name: '读者',
                          seatId: 'A2',
                          isSitting: true,
                          isReading: true,
                          bookTitle: '《林间笔记》',
                          remainingSeconds: 1480
                        }
                      },
                      null,
                      2
                    )}
              </pre>
            </div>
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
    zIndex: 55,
    background: 'rgba(20, 18, 15, 0.5)',
    backdropFilter: 'blur(6px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  modal: {
    width: 'min(880px, 100%)',
    maxHeight: '90vh',
    background: '#faf6ee',
    borderRadius: 18,
    border: '1px solid rgba(110, 88, 62, 0.25)',
    boxShadow: '0 24px 64px rgba(0,0,0,0.28)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  header: {
    padding: '15px 20px',
    borderBottom: '1px solid rgba(110, 88, 62, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    border: '1px solid rgba(0,0,0,0.1)',
    background: '#fff',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: {
    padding: 20,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 14
  },
  modeGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 12
  },
  modeCard: {
    textAlign: 'left',
    padding: 14,
    borderRadius: 14,
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#fff',
    cursor: 'pointer'
  },
  modeCardActive: {
    borderColor: '#2f5d4b',
    background: '#e7f2ed',
    boxShadow: 'inset 0 0 0 1px #2f5d4b'
  },
  modeTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontWeight: 700,
    fontSize: 14,
    marginBottom: 6
  },
  modeDesc: {
    fontSize: 12.5,
    lineHeight: 1.55,
    color: '#53493d'
  },
  card: {
    background: '#fffcf7',
    borderRadius: 14,
    border: '1px solid rgba(110, 88, 62, 0.16)',
    padding: 14
  },
  cardTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontWeight: 700,
    fontSize: 13.5
  },
  input: {
    flex: 1,
    padding: '8px 11px',
    borderRadius: 9,
    border: '1px solid rgba(110, 88, 62, 0.28)',
    background: '#fff',
    fontSize: 13
  },
  applyBtn: {
    padding: '8px 15px',
    borderRadius: 9,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer'
  },
  boundaryGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 12
  },
  localBox: {
    background: '#edf6f1',
    border: '1px solid rgba(47, 93, 75, 0.24)',
    borderRadius: 14,
    padding: 14
  },
  netBox: {
    background: '#fdf5ea',
    border: '1px solid rgba(180, 125, 50, 0.25)',
    borderRadius: 14,
    padding: 14,
    display: 'flex',
    flexDirection: 'column'
  },
  boxHead: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontWeight: 700,
    fontSize: 13.5,
    marginBottom: 8
  },
  storageTag: {
    fontSize: 11.5,
    padding: '5px 8px',
    borderRadius: 8,
    background: 'rgba(255,255,255,0.7)',
    color: '#224a3a',
    marginBottom: 8,
    wordBreak: 'break-all'
  },
  ul: {
    margin: 0,
    paddingLeft: 18,
    fontSize: 12.5,
    lineHeight: 1.75,
    color: '#2b4036'
  },
  pre: {
    margin: 0,
    padding: 10,
    borderRadius: 10,
    background: 'rgba(34, 28, 22, 0.88)',
    color: '#f3ead9',
    fontSize: 11.5,
    lineHeight: 1.45,
    overflow: 'auto',
    maxHeight: 205,
    flex: 1
  }
};
