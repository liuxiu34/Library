import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Lock, Sparkles, User, X } from 'lucide-react';
import {
  DEFAULT_AVATARS,
  EYE_COLOR_OPTIONS,
  FACE_STYLE_OPTIONS,
  GLASSES_OPTIONS,
  HAIR_COLORS,
  HAIR_STYLE_OPTIONS,
  OUTFIT_COLORS,
  OUTFIT_STYLE_OPTIONS,
  SKIN_TONES
} from '../data/presets';
import {
  animateAvatarRig,
  applyAvatarCustomization,
  createAvatarRig,
  disposeAvatarRig
} from '../scene/avatarBuilder';
import type { AvatarConfig, Gender } from '../types/room';

interface AvatarCustomizerModalProps {
  isOpen: boolean;
  name: string;
  avatar: AvatarConfig;
  onNameChange: (name: string) => void;
  onAvatarChange: (next: AvatarConfig) => void;
  onClose: () => void;
}

export const AvatarCustomizerModal: React.FC<AvatarCustomizerModalProps> = ({
  isOpen,
  name,
  avatar,
  onNameChange,
  onAvatarChange,
  onClose
}) => {
  const previewRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ReturnType<typeof createAvatarRig> | null>(null);

  useEffect(() => {
    if (!isOpen || !previewRef.current) return;
    const container = previewRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ece4d6');

    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      25
    );
    camera.position.set(0, 1.15, 2.85);
    camera.lookAt(0, 0.96, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#fffaf0', '#8f7d68', 0.9);
    const dir = new THREE.DirectionalLight('#fff4de', 1.35);
    dir.position.set(2.5, 4.5, 3.5);
    dir.castShadow = true;
    const rim = new THREE.DirectionalLight('#cce4f5', 0.5);
    rim.position.set(-2.5, 2.5, -2.5);
    scene.add(hemi, dir, rim);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.6, 0.08, 32),
      new THREE.MeshStandardMaterial({ color: '#cbb99e', roughness: 0.55 })
    );
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const rig = createAvatarRig(avatar, name, 0);
    rig.labelSprite.visible = false;
    scene.add(rig.root);
    rigRef.current = rig;

    let dragging = false;
    let lastX = 0;
    let rotY = 0.18;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    };
    const onUp = () => {
      dragging = false;
    };
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let raf = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;
      if (!dragging) rotY += dt * 0.35;
      rig.root.rotation.y = rotY;
      animateAvatarRig(
        rig,
        { time: elapsed, speed: 0, isSitting: false, isReading: false, bookColor: null },
        dt
      );
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      disposeAvatarRig(rig);
      rigRef.current = null;
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (rigRef.current) {
      applyAvatarCustomization(rigRef.current, avatar);
    }
  }, [avatar]);

  if (!isOpen) return null;

  const switchGender = (gender: Gender) => {
    const preset = DEFAULT_AVATARS[gender];
    onAvatarChange({
      ...avatar,
      gender,
      hairStyle: preset.hairStyle,
      outfitStyle: preset.outfitStyle,
      skinTone: preset.skinTone,
      eyeColor: preset.eyeColor
    });
  };

  const compatibleOutfits = OUTFIT_STYLE_OPTIONS.filter((o) => o.gender === avatar.gender);

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <User size={20} color="#2f5d4b" />
            <div>
              <div style={{ fontSize: 17, fontWeight: 700 }}>动漫角色外观定制（固定男女双模）</div>
              <div style={{ fontSize: 12, color: '#6b6052', marginTop: 2 }}>
                清新舒适的动漫风格 VRM 角色；固定男 / 女基础模型，仅开放头发、面容与服装定制
              </div>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>

        <div style={styles.body}>
          {/* Left: Live 3D Anime Preview */}
          <div style={styles.previewCol}>
            <div ref={previewRef} style={styles.previewBox} />
            <div style={{ fontSize: 11, textAlign: 'center', color: '#786b5c', marginTop: 5 }}>
              可按住鼠标左键拖动 360° 查看角色细节
            </div>

            <div style={styles.genderRow}>
              <button
                style={{
                  ...styles.genderBtn,
                  ...(avatar.gender === 'male' ? styles.genderBtnActive : {})
                }}
                onClick={() => switchGender('male')}
              >
                默认男生模型
              </button>
              <button
                style={{
                  ...styles.genderBtn,
                  ...(avatar.gender === 'female' ? styles.genderBtnActive : {})
                }}
                onClick={() => switchGender('female')}
              >
                默认女生模型
              </button>
            </div>

            <div style={styles.lockNote}>
              <Lock size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                <strong>基础体态锁定：</strong>男（1.74m）/ 女（1.62m）固定体型与站坐阅读动画不可修改，仅可更换右侧「头发 / 脸部 / 衣服」。
              </span>
            </div>

            <div style={{ marginTop: 10 }}>
              <label style={styles.label}>读者昵称（头顶铭牌显示）</label>
              <input
                type="text"
                maxLength={12}
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="输入你的昵称"
                style={styles.input}
              />
            </div>
          </div>

          {/* Right: Hair, Face, Clothes */}
          <div style={styles.controlsCol} className="reader-scroll">
            {/* 1. Hair */}
            <section style={styles.section}>
              <div style={styles.sectionTitle}>
                <Sparkles size={15} color="#2f5d4b" /> 1. 头发造型与发色（支持发丝物理飘动）
              </div>
              <div style={styles.chipGrid}>
                {HAIR_STYLE_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    style={{
                      ...styles.chip,
                      ...(avatar.hairStyle === item.id ? styles.chipActive : {})
                    }}
                    onClick={() => onAvatarChange({ ...avatar, hairStyle: item.id })}
                  >
                    <span>{item.label}</span>
                    <span style={{ fontSize: 10.5, opacity: 0.72 }}>{item.tag}</span>
                  </button>
                ))}
              </div>
              <div style={styles.swatchRow}>
                {HAIR_COLORS.map((c) => (
                  <button
                    key={c.color}
                    title={c.label}
                    onClick={() => onAvatarChange({ ...avatar, hairColor: c.color })}
                    style={{
                      ...styles.swatch,
                      background: c.color,
                      outline:
                        avatar.hairColor === c.color ? '3px solid #2f5d4b' : '1px solid rgba(0,0,0,0.2)',
                      outlineOffset: 2
                    }}
                  />
                ))}
              </div>
            </section>

            {/* 2. Face */}
            <section style={styles.section}>
              <div style={styles.sectionTitle}>2. 脸部神态、肤色、瞳色与眼镜</div>
              <div style={styles.chipGrid}>
                {FACE_STYLE_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    style={{
                      ...styles.chip,
                      ...(avatar.faceStyle === f.id ? styles.chipActive : {})
                    }}
                    onClick={() => onAvatarChange({ ...avatar, faceStyle: f.id })}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ fontSize: 12, color: '#6b6052', fontWeight: 600 }}>肤色</span>
                  {SKIN_TONES.map((s) => (
                    <button
                      key={s.id}
                      title={s.label}
                      onClick={() => onAvatarChange({ ...avatar, skinTone: s.id })}
                      style={{
                        ...styles.swatch,
                        width: 24,
                        height: 24,
                        background: s.color,
                        outline:
                          avatar.skinTone === s.id ? '2.5px solid #2f5d4b' : '1px solid rgba(0,0,0,0.2)',
                        outlineOffset: 2
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ fontSize: 12, color: '#6b6052', fontWeight: 600 }}>瞳色</span>
                  {EYE_COLOR_OPTIONS.map((e) => (
                    <button
                      key={e.id}
                      title={e.label}
                      onClick={() => onAvatarChange({ ...avatar, eyeColor: e.id })}
                      style={{
                        ...styles.swatch,
                        width: 22,
                        height: 22,
                        background: e.color,
                        outline:
                          avatar.eyeColor === e.id ? '2.5px solid #2f5d4b' : '1px solid rgba(0,0,0,0.2)',
                        outlineOffset: 2
                      }}
                    />
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {GLASSES_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    style={{
                      ...styles.miniBtn,
                      ...(avatar.glasses === g.id ? styles.chipActive : {})
                    }}
                    onClick={() => onAvatarChange({ ...avatar, glasses: g.id })}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </section>

            {/* 3. Clothes */}
            <section style={styles.section}>
              <div style={styles.sectionTitle}>3. 服装款式与色调</div>
              <div style={styles.chipGrid}>
                {compatibleOutfits.map((o) => (
                  <button
                    key={o.id}
                    style={{
                      ...styles.chip,
                      ...(avatar.outfitStyle === o.id ? styles.chipActive : {})
                    }}
                    onClick={() => onAvatarChange({ ...avatar, outfitStyle: o.id })}
                  >
                    <span>{o.label}</span>
                    <span style={{ fontSize: 10.5, opacity: 0.72 }}>{o.tag}</span>
                  </button>
                ))}
              </div>
              <div style={styles.swatchRow}>
                {OUTFIT_COLORS.map((p) => (
                  <button
                    key={p.primary}
                    title={p.label}
                    onClick={() =>
                      onAvatarChange({
                        ...avatar,
                        outfitColor: p.primary
                      })
                    }
                    style={{
                      ...styles.swatch,
                      background: p.primary,
                      outline:
                        avatar.outfitColor === p.primary ? '3px solid #2f5d4b' : '1px solid rgba(0,0,0,0.2)',
                      outlineOffset: 2
                    }}
                  />
                ))}
              </div>
            </section>
          </div>
        </div>

        <div style={styles.footer}>
          <span style={{ fontSize: 12, color: '#6b6052' }}>
            外观实时同步至 3D 阅览室（第三人称可查看全身穿搭与动态头发）
          </span>
          <button style={styles.primaryBtn} onClick={onClose}>
            保存并回到阅览室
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
    maxHeight: '92vh',
    background: '#faf6ee',
    borderRadius: 20,
    border: '1px solid rgba(110, 88, 62, 0.25)',
    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.28)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden'
  },
  header: {
    padding: '15px 22px',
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
  body: {
    display: 'grid',
    gridTemplateColumns: '300px 1fr',
    gap: 20,
    padding: 20,
    overflow: 'hidden',
    flex: 1
  },
  previewCol: {
    display: 'flex',
    flexDirection: 'column'
  },
  previewBox: {
    width: '100%',
    height: 290,
    borderRadius: 16,
    overflow: 'hidden',
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#ece4d6'
  },
  genderRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 8,
    marginTop: 8
  },
  genderBtn: {
    padding: '9px 10px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.25)',
    background: '#fff',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer'
  },
  genderBtnActive: {
    background: '#2f5d4b',
    color: '#fff',
    borderColor: '#2f5d4b'
  },
  lockNote: {
    marginTop: 9,
    padding: '8px 10px',
    borderRadius: 10,
    background: 'rgba(180, 140, 86, 0.12)',
    border: '1px solid rgba(180, 140, 86, 0.28)',
    fontSize: 11.5,
    lineHeight: 1.5,
    color: '#5a4a35',
    display: 'flex',
    gap: 7
  },
  label: {
    display: 'block',
    fontSize: 12,
    fontWeight: 600,
    color: '#5a4f43',
    marginBottom: 4
  },
  input: {
    width: '100%',
    padding: '8px 11px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.28)',
    background: '#fff',
    fontSize: 13.5,
    outline: 'none'
  },
  controlsCol: {
    overflowY: 'auto',
    paddingRight: 6,
    display: 'flex',
    flexDirection: 'column',
    gap: 14
  },
  section: {
    background: '#fffcf7',
    border: '1px solid rgba(110, 88, 62, 0.14)',
    borderRadius: 14,
    padding: 13
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 700,
    marginBottom: 10,
    display: 'flex',
    alignItems: 'center',
    gap: 6
  },
  chipGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
    gap: 7
  },
  chip: {
    padding: '7px 10px',
    borderRadius: 10,
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#fff',
    cursor: 'pointer',
    fontSize: 12.5,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    fontWeight: 500
  },
  chipActive: {
    background: '#e5f0eb',
    borderColor: '#2f5d4b',
    color: '#1e4637',
    fontWeight: 700
  },
  miniBtn: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid rgba(110, 88, 62, 0.2)',
    background: '#fff',
    fontSize: 12,
    cursor: 'pointer'
  },
  swatchRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 9,
    marginTop: 11
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: '50%',
    border: 'none',
    cursor: 'pointer'
  },
  footer: {
    padding: '12px 22px',
    borderTop: '1px solid rgba(110, 88, 62, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: '#f4eee3'
  },
  primaryBtn: {
    padding: '9px 20px',
    borderRadius: 10,
    border: 'none',
    background: '#2f5d4b',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13.5,
    cursor: 'pointer'
  }
};
