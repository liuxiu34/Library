import React from 'react';
import { Compass, Eye, HelpCircle, Users, X } from 'lucide-react';
import type { CameraMode } from '../types/room';

interface CameraGuideModalProps {
  isOpen: boolean;
  currentMode: CameraMode;
  onSelectMode: (mode: CameraMode) => void;
  onClose: () => void;
}

export const CameraGuideModal: React.FC<CameraGuideModalProps> = ({
  isOpen,
  currentMode,
  onSelectMode,
  onClose
}) => {
  if (!isOpen) return null;

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <HelpCircle size={19} color="#2f5d4b" />
            <span style={{ fontSize: 16.5, fontWeight: 700 }}>3D 视角优化方案说明（第一人称 vs 第三人称）</span>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div style={styles.body}>
          <p style={{ marginTop: 0, fontSize: 13.5, lineHeight: 1.65, color: '#4d4338' }}>
            传统网页 3D 第一人称容易出现「鼠标被锁定点不到按钮」「卡在桌角」「坐下后穿模」等问题。本原型对三种视角做了针对性优化，你可以随时按 <strong>V 键</strong> 或点击顶部按钮切换体验：
          </p>

          <div style={styles.grid}>
            <div
              style={{
                ...styles.card,
                ...(currentMode === 'overview' ? styles.cardActive : {})
              }}
              onClick={() => onSelectMode('overview')}
            >
              <div style={styles.cardHead}>
                <Compass size={17} color="#2f5d4b" />
                <span>1. 全景选座视角（进门默认）</span>
              </div>
              <ul style={styles.ul}>
                <li>一进馆先俯瞰全厅，绿色光圈即空座，其余为在读读者</li>
                <li>点击任意空座自动走过过道并落座，省去繁琐找路</li>
                <li>按 <strong>Tab</strong> 或数字键 <strong>1</strong> 随时一键俯瞰空位</li>
              </ul>
            </div>

            <div
              style={{
                ...styles.card,
                ...(currentMode === 'third-person' ? styles.cardActive : {})
              }}
              onClick={() => onSelectMode('third-person')}
            >
              <div style={styles.cardHead}>
                <Users size={17} color="#2f5d4b" />
                <span>2. 第三人称跟拍视角（推荐漫步）</span>
              </div>
              <ul style={styles.ul}>
                <li>可完整欣赏自己定制的男女模型、发型、面容与穿搭</li>
                <li>带<strong>射线防遮挡弹簧臂</strong>：靠近书架/墙壁自动拉近不穿帮</li>
                <li>入座自动切为斜后方桌面伴读构图，氛围感强</li>
              </ul>
            </div>

            <div
              style={{
                ...styles.card,
                ...(currentMode === 'first-person' ? styles.cardActive : {})
              }}
              onClick={() => onSelectMode('first-person')}
            >
              <div style={styles.cardHead}>
                <Eye size={17} color="#2f5d4b" />
                <span>3. 优化第一人称视角（沉浸）</span>
              </div>
              <ul style={styles.ul}>
                <li><strong>默认免锁鼠</strong>：左键照常直接点击空座与书籍，右键/长按拖拽转向</li>
                <li><strong>自动沿桌边滑动碰撞 + 点击空座过道寻路</strong>，绝不卡死桌角</li>
                <li><strong>入座自动降维</strong>：平滑落到桌面眼平视角看台灯与书本，并可选按 <strong>F</strong> 锁鼠</li>
              </ul>
            </div>

            <div
              style={{
                ...styles.card,
                ...(currentMode === 'desk-reading' ? styles.cardActive : {})
              }}
            >
              <div style={styles.cardHead}>
                <Compass size={17} color="#2f5d4b" />
                <span>4. 半沉浸桌面真书视角（默认读书方式）</span>
              </div>
              <ul style={styles.ul}>
                <li>入座点「开始读书」后镜头滑向橡木桌面，直接翻阅 3D 立体翻页实体书</li>
                <li><strong>鼠标拖拽左右扭头</strong>可观察身旁书友与馆内光线，按 <strong>R</strong> 回正看书</li>
                <li><strong>滚轮缩放/倾角/换眼镜</strong>可调视角远近、书架倾斜角度（15°–75°，默认 60°）与镜框；进入读书 10 秒无操作或点「一键沉浸」后四周界面自动收起，鼠标停在底部菜单原位 2 秒不动即可唤出</li>
              </ul>
            </div>
          </div>
        </div>

        <div style={styles.footer}>
          <span style={{ fontSize: 12, color: '#6b6052' }}>
            快捷键：WASD 行走 · E 就近入座/起身 · V 切换视角 · Tab 俯瞰找座 · F 第一人称锁鼠
          </span>
          <button style={styles.okBtn} onClick={onClose}>
            知道了
          </button>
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
    background: 'rgba(20, 18, 15, 0.45)',
    backdropFilter: 'blur(5px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20
  },
  modal: {
    width: 'min(860px, 100%)',
    background: '#faf6ee',
    borderRadius: 18,
    border: '1px solid rgba(110, 88, 62, 0.24)',
    boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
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
    padding: 20
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
    gap: 12
  },
  card: {
    padding: 14,
    borderRadius: 14,
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#fffcf7',
    cursor: 'pointer'
  },
  cardActive: {
    borderColor: '#2f5d4b',
    background: '#e7f2ed',
    boxShadow: 'inset 0 0 0 1px #2f5d4b'
  },
  cardHead: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontWeight: 700,
    fontSize: 13.5,
    marginBottom: 8
  },
  ul: {
    margin: 0,
    paddingLeft: 18,
    fontSize: 12.5,
    lineHeight: 1.65,
    color: '#483f35'
  },
  footer: {
    padding: '12px 20px',
    background: '#f3ede1',
    borderTop: '1px solid rgba(110, 88, 62, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  okBtn: {
    padding: '8px 18px',
    borderRadius: 9,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer'
  }
};
