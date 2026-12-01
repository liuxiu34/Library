import React from 'react';
import { Armchair, BookOpen, Clock, Users, X } from 'lucide-react';
import type { SeatRuntimeState } from '../types/room';

interface SeatDirectoryDrawerProps {
  isOpen: boolean;
  seats: SeatRuntimeState[];
  selfId: string;
  botsEnabled: boolean;
  onToggleBots: (enabled: boolean) => void;
  onPickSeat: (seatId: string) => void;
  onClose: () => void;
}

function fmtTimer(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SeatDirectoryDrawer: React.FC<SeatDirectoryDrawerProps> = ({
  isOpen,
  seats,
  selfId,
  botsEnabled,
  onToggleBots,
  onPickSeat,
  onClose
}) => {
  if (!isOpen) return null;

  const emptyCount = seats.filter((s) => !s.occupantId).length;

  return (
    <div style={styles.drawer} className="hud-glass">
      <div style={styles.header}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Armchair size={17} color="#2f5d4b" /> 座位分布与同馆书友
          </div>
          <div style={{ fontSize: 12, color: '#6b6052', marginTop: 2 }}>
            当前空座 {emptyCount} / {seats.length} 个 · 点击任意绿标空座自动走过去坐下
          </div>
        </div>
        <button style={styles.closeBtn} onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div style={styles.botToggleRow}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={botsEnabled}
            onChange={(e) => onToggleBots(e.target.checked)}
          />
          <Users size={14} color="#2f5d4b" />
          <span>显示同馆 AI 自习书友（模拟他人在座阅读与定时离座）</span>
        </label>
      </div>

      <div style={styles.list} className="reader-scroll">
        {seats.map((seat) => {
          const isSelf = seat.occupantId === selfId;
          const occupied = Boolean(seat.occupantId);
          return (
            <div
              key={seat.id}
              style={{
                ...styles.seatItem,
                borderColor: isSelf
                  ? '#d97706'
                  : occupied
                    ? 'rgba(110, 88, 62, 0.16)'
                    : 'rgba(47, 140, 98, 0.35)',
                background: isSelf
                  ? 'rgba(254, 243, 199, 0.72)'
                  : occupied
                    ? 'rgba(255, 255, 255, 0.6)'
                    : 'rgba(236, 253, 245, 0.78)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{seat.label}</div>
                  <div style={{ fontSize: 11.5, color: '#6b6052' }}>{seat.zone}</div>
                </div>

                {!occupied ? (
                  <button style={styles.sitBtn} onClick={() => onPickSeat(seat.id)}>
                    去坐这里
                  </button>
                ) : isSelf ? (
                  <span style={styles.selfBadge}>我的座位</span>
                ) : (
                  <span style={styles.occBadge}>已占座</span>
                )}
              </div>

              {occupied && (
                <div style={styles.occMeta}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <BookOpen size={12} /> {seat.occupantName} · {seat.bookTitle || '思考整理中'}
                  </span>
                  {seat.remainingSeconds > 0 && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontWeight: 600 }}>
                      <Clock size={12} /> {fmtTimer(seat.remainingSeconds)}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  drawer: {
    position: 'fixed',
    top: 76,
    right: 16,
    bottom: 84,
    width: 'min(360px, calc(100vw - 32px))',
    borderRadius: 18,
    zIndex: 35,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  header: {
    padding: '14px 16px',
    borderBottom: '1px solid rgba(110, 88, 62, 0.15)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    border: '1px solid rgba(0,0,0,0.1)',
    background: '#fff',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  botToggleRow: {
    padding: '9px 16px',
    background: 'rgba(243, 237, 225, 0.7)',
    borderBottom: '1px solid rgba(110, 88, 62, 0.12)'
  },
  list: {
    flex: 1,
    overflowY: 'auto',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 8
  },
  seatItem: {
    padding: '10px 12px',
    borderRadius: 12,
    border: '1px solid'
  },
  sitBtn: {
    padding: '5px 11px',
    borderRadius: 8,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer'
  },
  selfBadge: {
    padding: '3px 9px',
    borderRadius: 999,
    background: '#d97706',
    color: '#fff',
    fontSize: 11.5,
    fontWeight: 600
  },
  occBadge: {
    padding: '3px 9px',
    borderRadius: 999,
    background: 'rgba(100, 116, 139, 0.18)',
    color: '#475569',
    fontSize: 11.5,
    fontWeight: 600
  },
  occMeta: {
    marginTop: 7,
    paddingTop: 6,
    borderTop: '1px dashed rgba(110, 88, 62, 0.16)',
    fontSize: 11.5,
    color: '#52473c',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  }
};
