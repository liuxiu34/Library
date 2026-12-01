import type {
  AvatarConfig,
  BoxCollider,
  EyeColorId,
  FaceStyleId,
  Gender,
  GlassesStyle,
  HairStyleId,
  OutfitStyleId,
  SeatLayout,
  SkinToneId
} from '../types/room';

export const ROOM_BOUNDS = {
  minX: -14.3,
  maxX: 14.3,
  minZ: -8.3,
  maxZ: 8.3
};

export const ENTRANCE_SPAWN = {
  x: 0,
  z: 7.0,
  yaw: Math.PI
};

export const DEFAULT_AVATARS: Record<Gender, AvatarConfig> = {
  male: {
    gender: 'male',
    hairStyle: 'male_hoodie',
    hairColor: '#2c272c',
    skinTone: 'natural',
    eyeColor: 'brown',
    faceStyle: 'calm',
    glasses: 'square',
    outfitStyle: 'male_hoodie',
    outfitColor: '#ffffff',
    accentColor: '#e7dfd3'
  },
  female: {
    gender: 'female',
    hairStyle: 'female_uniform',
    hairColor: '#3d2c26',
    skinTone: 'fair',
    eyeColor: 'amber',
    faceStyle: 'smile',
    glasses: 'none',
    outfitStyle: 'female_uniform',
    outfitColor: '#ffffff',
    accentColor: '#f3eadf'
  }
};

export const ANIME_MODEL_HEIGHTS: Record<OutfitStyleId, number> = {
  male_hoodie: 1.74,
  male_uniform: 1.872,
  female_casual: 1.703,
  female_sporty: 1.667,
  female_uniform: 1.587,
  female_twintail: 1.616
};

export const HAIR_STYLE_OPTIONS: { id: HairStyleId; label: string; tag: string }[] = [
  { id: 'male_hoodie', label: '清爽短碎发', tag: '男生默认' },
  { id: 'male_uniform', label: '学院偏分短发', tag: '斯文' },
  { id: 'female_uniform', label: '清新齐肩发', tag: '女生默认' },
  { id: 'female_sporty', label: '元气蓬松短发', tag: '活力' },
  { id: 'female_casual', label: '柔顺微卷中发', tag: '优雅' },
  { id: 'female_longhair', label: '温柔黑长直发', tag: '文静' },
  { id: 'female_twintail', label: '俏皮双马尾', tag: '灵动' }
];

export const HAIR_COLORS: { color: string; label: string }[] = [
  { color: '#2b282e', label: '深墨黑' },
  { color: '#4d362e', label: '柔栗棕' },
  { color: '#7a5238', label: '浅茶棕' },
  { color: '#c49b63', label: '蜂蜜金' },
  { color: '#547394', label: '海雾蓝' },
  { color: '#b56e80', label: '干枯玫瑰' },
  { color: '#a8adb8', label: '月光银灰' },
  { color: '#6b4d78', label: '暮烟紫' }
];

export const SKIN_TONES: { id: SkinToneId; color: string; hex: string; shade: string; label: string }[] = [
  { id: 'fair', color: '#ffe8dc', hex: '#ffffff', shade: '#f3c7c4', label: '白皙瓷肌' },
  { id: 'natural', color: '#f7d5c0', hex: '#fae9de', shade: '#ebb9ae', label: '自然柔肤' },
  { id: 'warm', color: '#ebc0a2', hex: '#f2d3be', shade: '#dea291', label: '暖调元气' },
  { id: 'tan', color: '#d6a17e', hex: '#deb395', shade: '#c4866e', label: '健康浅麦' }
];

export const EYE_COLOR_OPTIONS: { id: EyeColorId; color: string; label: string }[] = [
  { id: 'brown', color: '#52342a', label: '深棕瞳' },
  { id: 'amber', color: '#b5743c', label: '琥珀瞳' },
  { id: 'blue', color: '#467ec4', label: '晴空蓝' },
  { id: 'green', color: '#4b946c', label: '森系绿' },
  { id: 'purple', color: '#7b5cb0', label: '星尘紫' },
  { id: 'grey', color: '#7b8794', label: '烟雨灰' }
];

export const FACE_STYLE_OPTIONS: { id: FaceStyleId; label: string }[] = [
  { id: 'calm', label: '专注宁静' },
  { id: 'smile', label: '温柔微笑' },
  { id: 'bright', label: '明朗开心' },
  { id: 'cool', label: '沉稳松弛' },
  { id: 'cozy', label: '惬意微眯' }
];

export const GLASSES_OPTIONS: { id: GlassesStyle; label: string }[] = [
  { id: 'none', label: '不戴眼镜' },
  { id: 'round', label: '细框圆镜' },
  { id: 'square', label: '黑框方镜' },
  { id: 'half', label: '斯文半框' }
];

export const OUTFIT_STYLE_OPTIONS: { id: OutfitStyleId; gender: Gender; label: string; tag: string }[] = [
  { id: 'male_hoodie', gender: 'male', label: '休闲卫衣 + 长裤', tag: '男生款' },
  { id: 'male_uniform', gender: 'male', label: '学院西服 + 领带', tag: '男生款' },
  { id: 'female_uniform', gender: 'female', label: '学院西装 + 长裤', tag: '女生款' },
  { id: 'female_casual', gender: 'female', label: '日常夹克 + 休闲裤', tag: '女生款' },
  { id: 'female_sporty', gender: 'female', label: '运动卫衣 + 长裤', tag: '女生款' },
  { id: 'female_twintail', gender: 'female', label: '长袖制服 + 西裤', tag: '女生款' }
];

export const OUTFIT_COLORS: { primary: string; label: string }[] = [
  { primary: '#ffffff', label: '原色经典' },
  { primary: '#7ca2bd', label: '浅雾蓝' },
  { primary: '#8eb59c', label: '鼠尾草绿' },
  { primary: '#d4a59a', label: '豆沙粉' },
  { primary: '#d9c6a5', label: '燕麦奶茶' },
  { primary: '#a698bf', label: '香芋紫' },
  { primary: '#8c949e', label: '高级浅灰' },
  { primary: '#ba7373', label: '复古砖红' }
];

const VALID_HAIRS = new Set<string>(HAIR_STYLE_OPTIONS.map((x) => x.id));
const VALID_OUTFITS = new Set<string>(OUTFIT_STYLE_OPTIONS.map((x) => x.id));
const VALID_GLASSES = new Set<string>(GLASSES_OPTIONS.map((x) => x.id));
const VALID_SKINS = new Set<string>(SKIN_TONES.map((x) => x.id));
const VALID_EYES = new Set<string>(EYE_COLOR_OPTIONS.map((x) => x.id));

/** Safely migrates any older saved profile to the anime VRM schema. */
export function normalizeAvatarConfig(raw: Partial<AvatarConfig> | null | undefined): AvatarConfig {
  const gender: Gender = raw?.gender === 'female' ? 'female' : 'male';
  const def = DEFAULT_AVATARS[gender];
  const outfitMatchesGender =
    raw?.outfitStyle &&
    VALID_OUTFITS.has(raw.outfitStyle) &&
    OUTFIT_STYLE_OPTIONS.find((o) => o.id === raw.outfitStyle)?.gender === gender;

  return {
    gender,
    hairStyle: raw?.hairStyle && VALID_HAIRS.has(raw.hairStyle) ? raw.hairStyle : def.hairStyle,
    hairColor: raw?.hairColor || def.hairColor,
    skinTone: raw?.skinTone && VALID_SKINS.has(raw.skinTone) ? raw.skinTone : def.skinTone,
    eyeColor: raw?.eyeColor && VALID_EYES.has(raw.eyeColor) ? raw.eyeColor : def.eyeColor,
    faceStyle: raw?.faceStyle || def.faceStyle,
    glasses: raw?.glasses && VALID_GLASSES.has(raw.glasses) ? raw.glasses : def.glasses,
    outfitStyle: outfitMatchesGender ? (raw!.outfitStyle as OutfitStyleId) : def.outfitStyle,
    outfitColor: raw?.outfitColor || def.outfitColor,
    accentColor: raw?.accentColor || def.accentColor
  };
}

export const READING_DURATION_PRESETS: { seconds: number; label: string; desc: string }[] = [
  { seconds: 60, label: '1 分钟（演示快测）', desc: '快速体验入座倒计时与超时自动离座' },
  { seconds: 10 * 60, label: '10 分钟（短篇速览）', desc: '适合快速翻阅导入的文章或画册' },
  { seconds: 25 * 60, label: '25 分钟（番茄专注）', desc: '标准单轮深度阅读时长' },
  { seconds: 45 * 60, label: '45 分钟（长时研读）', desc: '整节自习阅读时段' }
];

export const SEAT_LAYOUTS: SeatLayout[] = [
  {
    id: 'A1',
    label: 'A1 · 左桌北靠窗',
    zone: '中央共读区 · 左',
    x: -5.3,
    z: -1.78,
    chairYaw: 0,
    deskX: -5.3,
    deskZ: -0.95,
    lampX: -5.85,
    lampZ: -0.78,
    approachX: -5.3,
    approachZ: -2.65
  },
  {
    id: 'A2',
    label: 'A2 · 左桌北内侧',
    zone: '中央共读区 · 左',
    x: -3.1,
    z: -1.78,
    chairYaw: 0,
    deskX: -3.1,
    deskZ: -0.95,
    lampX: -2.55,
    lampZ: -0.78,
    approachX: -3.1,
    approachZ: -2.65
  },
  {
    id: 'A3',
    label: 'A3 · 左桌南外侧',
    zone: '中央共读区 · 左',
    x: -5.3,
    z: 0.58,
    chairYaw: Math.PI,
    deskX: -5.3,
    deskZ: -0.25,
    lampX: -5.85,
    lampZ: -0.42,
    approachX: -5.3,
    approachZ: 1.45
  },
  {
    id: 'A4',
    label: 'A4 · 左桌南内侧',
    zone: '中央共读区 · 左',
    x: -3.1,
    z: 0.58,
    chairYaw: Math.PI,
    deskX: -3.1,
    deskZ: -0.25,
    lampX: -2.55,
    lampZ: -0.42,
    approachX: -3.1,
    approachZ: 1.45
  },
  {
    id: 'B1',
    label: 'B1 · 右桌北内侧',
    zone: '中央共读区 · 右',
    x: 3.1,
    z: -1.78,
    chairYaw: 0,
    deskX: 3.1,
    deskZ: -0.95,
    lampX: 2.55,
    lampZ: -0.78,
    approachX: 3.1,
    approachZ: -2.65
  },
  {
    id: 'B2',
    label: 'B2 · 右桌北靠窗',
    zone: '中央共读区 · 右',
    x: 5.3,
    z: -1.78,
    chairYaw: 0,
    deskX: 5.3,
    deskZ: -0.95,
    lampX: 5.85,
    lampZ: -0.78,
    approachX: 5.3,
    approachZ: -2.65
  },
  {
    id: 'B3',
    label: 'B3 · 右桌南内侧',
    zone: '中央共读区 · 右',
    x: 3.1,
    z: 0.58,
    chairYaw: Math.PI,
    deskX: 3.1,
    deskZ: -0.25,
    lampX: 2.55,
    lampZ: -0.42,
    approachX: 3.1,
    approachZ: 1.45
  },
  {
    id: 'B4',
    label: 'B4 · 右桌南外侧',
    zone: '中央共读区 · 右',
    x: 5.3,
    z: 0.58,
    chairYaw: Math.PI,
    deskX: 5.3,
    deskZ: -0.25,
    lampX: 5.85,
    lampZ: -0.42,
    approachX: 5.3,
    approachZ: 1.45
  },
  {
    id: 'W1',
    label: 'W1 · 晴窗独坐席 1',
    zone: '北侧窗景静读席',
    x: -6.3,
    z: -5.45,
    chairYaw: Math.PI,
    deskX: -6.3,
    deskZ: -6.35,
    lampX: -6.9,
    lampZ: -6.55,
    approachX: -6.3,
    approachZ: -4.45
  },
  {
    id: 'W2',
    label: 'W2 · 晴窗独坐席 2',
    zone: '北侧窗景静读席',
    x: -2.1,
    z: -5.45,
    chairYaw: Math.PI,
    deskX: -2.1,
    deskZ: -6.35,
    lampX: -2.7,
    lampZ: -6.55,
    approachX: -2.1,
    approachZ: -4.45
  },
  {
    id: 'W3',
    label: 'W3 · 晴窗独坐席 3',
    zone: '北侧窗景静读席',
    x: 2.1,
    z: -5.45,
    chairYaw: Math.PI,
    deskX: 2.1,
    deskZ: -6.35,
    lampX: 1.5,
    lampZ: -6.55,
    approachX: 2.1,
    approachZ: -4.45
  },
  {
    id: 'W4',
    label: 'W4 · 晴窗独坐席 4',
    zone: '北侧窗景静读席',
    x: 6.3,
    z: -5.45,
    chairYaw: Math.PI,
    deskX: 6.3,
    deskZ: -6.35,
    lampX: 5.7,
    lampZ: -6.55,
    approachX: 6.3,
    approachZ: -4.45
  }
];

export const ROOM_COLLIDERS: BoxCollider[] = [
  { id: 'table-left', minX: -6.55, maxX: -1.85, minZ: -1.42, maxZ: 0.22, height: 0.8 },
  { id: 'table-right', minX: 1.85, maxX: 6.55, minZ: -1.42, maxZ: 0.22, height: 0.8 },
  { id: 'desk-w1', minX: -7.2, maxX: -5.4, minZ: -6.95, maxZ: -5.95, height: 0.8 },
  { id: 'desk-w2', minX: -3.0, maxX: -1.2, minZ: -6.95, maxZ: -5.95, height: 0.8 },
  { id: 'desk-w3', minX: 1.2, maxX: 3.0, minZ: -6.95, maxZ: -5.95, height: 0.8 },
  { id: 'desk-w4', minX: 5.4, maxX: 7.2, minZ: -6.95, maxZ: -5.95, height: 0.8 },
  { id: 'reception', minX: 4.5, maxX: 8.2, minZ: 4.6, maxZ: 5.8, height: 1.05 },
  { id: 'shelves-west-outer', minX: -15.35, maxX: -14.3, minZ: -7.9, maxZ: 6.4, height: 3.45 },
  { id: 'shelves-west-inner', minX: -10.85, maxX: -9.85, minZ: -7.8, maxZ: 6.3, height: 3.45 },
  { id: 'shelves-east-inner', minX: 9.85, maxX: 10.85, minZ: -7.8, maxZ: 6.3, height: 3.45 },
  { id: 'shelves-east-outer', minX: 14.3, maxX: 15.35, minZ: -7.9, maxZ: 6.4, height: 3.45 }
];

export interface LibraryBaySpec {
  id: string;
  wing: 'west-outer' | 'west-inner' | 'east-inner' | 'east-outer';
  x: number;
  z: number;
  rotY: number;
  doubleSided: boolean;
  countryZh: string;
  countryEn: string;
  editionHint: string;
  hasTranslationPairs: boolean;
}

export const LIBRARY_BAY_LAYOUTS: LibraryBaySpec[] = [
  // Left Wing · Outer Wall Row (Single-sided, facing East)
  {
    id: 'WO-1',
    wing: 'west-outer',
    x: -14.78,
    z: -6.0,
    rotY: Math.PI / 2,
    doubleSided: false,
    countryZh: '中国古典 · B2 / E8',
    countryEn: 'CHINESE CLASSICS & PHILOSOPHY',
    editionHint: '哲学 · 兵法 · 原典区',
    hasTranslationPairs: false
  },
  {
    id: 'WO-2',
    wing: 'west-outer',
    x: -14.78,
    z: -2.5,
    rotY: Math.PI / 2,
    doubleSided: false,
    countryZh: '日本文学馆 · I313',
    countryEn: 'JAPANESE LITERATURE',
    editionHint: '原文底本 + 译本预留',
    hasTranslationPairs: true
  },
  {
    id: 'WO-3',
    wing: 'west-outer',
    x: -14.78,
    z: 1.0,
    rotY: Math.PI / 2,
    doubleSided: false,
    countryZh: '英国文学馆 · I561',
    countryEn: 'BRITISH LITERATURE',
    editionHint: 'EN 原文 + 中文对应',
    hasTranslationPairs: true
  },
  {
    id: 'WO-4',
    wing: 'west-outer',
    x: -14.78,
    z: 4.5,
    rotY: Math.PI / 2,
    doubleSided: false,
    countryZh: '法国文学馆 · I565',
    countryEn: 'FRENCH LITERATURE',
    editionHint: '外文原文 + 中文译本',
    hasTranslationPairs: true
  },

  // Left Wing · Inner Island Row (Double-sided, West aisle + East reading hall)
  {
    id: 'WI-1',
    wing: 'west-inner',
    x: -10.35,
    z: -6.0,
    rotY: Math.PI / 2,
    doubleSided: true,
    countryZh: '中国文学专架 · I247',
    countryEn: 'CHINESE FICTION & ESSAYS',
    editionHint: '中图法 I247 · 待全量上架',
    hasTranslationPairs: false
  },
  {
    id: 'WI-2',
    wing: 'west-inner',
    x: -10.35,
    z: -2.5,
    rotY: Math.PI / 2,
    doubleSided: true,
    countryZh: '东亚物语专架 · I313',
    countryEn: 'JAPANESE COLLECTION',
    editionHint: '原文 / 译文 对照专架',
    hasTranslationPairs: true
  },
  {
    id: 'WI-3',
    wing: 'west-inner',
    x: -10.35,
    z: 1.0,
    rotY: Math.PI / 2,
    doubleSided: true,
    countryZh: '英伦名著与学术 · I561',
    countryEn: 'UK CLASSICS · Q11 · F9',
    editionHint: 'EN Title / 中文名 双语索引',
    hasTranslationPairs: true
  },
  {
    id: 'WI-4',
    wing: 'west-inner',
    x: -10.35,
    z: 4.5,
    rotY: Math.PI / 2,
    doubleSided: true,
    countryZh: '法兰西经典专架 · I565',
    countryEn: 'FRENCH COLLECTION',
    editionHint: '1955年前公版无标注原文',
    hasTranslationPairs: true
  },

  // Right Wing · Inner Island Row (Double-sided, West reading hall + East aisle)
  {
    id: 'EI-1',
    wing: 'east-inner',
    x: 10.35,
    z: -6.0,
    rotY: -Math.PI / 2,
    doubleSided: true,
    countryZh: '美国文学专架 · I712',
    countryEn: 'AMERICAN LITERATURE',
    editionHint: 'EN Title / 中文名 对照',
    hasTranslationPairs: true
  },
  {
    id: 'EI-2',
    wing: 'east-inner',
    x: 10.35,
    z: -2.5,
    rotY: -Math.PI / 2,
    doubleSided: true,
    countryZh: '德语区文学专架 · I516',
    countryEn: 'GERMANIC LITERATURE',
    editionHint: '原文版 + 中文对应名',
    hasTranslationPairs: true
  },
  {
    id: 'EI-3',
    wing: 'east-inner',
    x: 10.35,
    z: 1.0,
    rotY: -Math.PI / 2,
    doubleSided: true,
    countryZh: '俄国文学专架 · I512',
    countryEn: 'RUSSIAN LITERATURE',
    editionHint: '俄苏文学原文 + 译本位',
    hasTranslationPairs: true
  },
  {
    id: 'EI-4',
    wing: 'east-inner',
    x: 10.35,
    z: 4.5,
    rotY: -Math.PI / 2,
    doubleSided: true,
    countryZh: '古希腊罗马与世界 · I14',
    countryEn: 'CLASSICS · B502 · WORLD',
    editionHint: '史诗 · 古希腊哲学 · 世界文学',
    hasTranslationPairs: true
  },

  // Right Wing · Outer Wall Row (Single-sided, facing West)
  {
    id: 'EO-1',
    wing: 'east-outer',
    x: 14.78,
    z: -6.0,
    rotY: -Math.PI / 2,
    doubleSided: false,
    countryZh: '北美文学延伸 · I712',
    countryEn: 'AMERICAN EXTENDED STACK',
    editionHint: '1955年前公版原文区',
    hasTranslationPairs: true
  },
  {
    id: 'EO-2',
    wing: 'east-outer',
    x: 14.78,
    z: -2.5,
    rotY: -Math.PI / 2,
    doubleSided: false,
    countryZh: '西方哲学思潮 · B516',
    countryEn: 'PHILOSOPHY & HUMANITIES',
    editionHint: '中图法 B 类哲学专架',
    hasTranslationPairs: true
  },
  {
    id: 'EO-3',
    wing: 'east-outer',
    x: 14.78,
    z: 1.0,
    rotY: -Math.PI / 2,
    doubleSided: false,
    countryZh: '工业技术与科学 · T1',
    countryEn: 'TECHNOLOGY & ENGINEERING',
    editionHint: '中图法 T 类工业技术区',
    hasTranslationPairs: true
  },
  {
    id: 'EO-4',
    wing: 'east-outer',
    x: 14.78,
    z: 4.5,
    rotY: -Math.PI / 2,
    doubleSided: false,
    countryZh: '历史传记典藏 · K204',
    countryEn: 'HISTORY & BIOGRAPHY',
    editionHint: '中图法 K 类历史地理区',
    hasTranslationPairs: false
  }
];

export interface BotTemplate {
  id: string;
  name: string;
  seatId: string;
  bookTitle: string;
  bookColor: string;
  remainingSeconds: number;
  sessionTotalSeconds: number;
  avatar: AvatarConfig;
}

export const BOT_TEMPLATES: BotTemplate[] = [
  {
    id: 'bot-linxi',
    name: '林溪',
    seatId: 'A1',
    bookTitle: '《林间笔记》',
    bookColor: '#3f6a58',
    remainingSeconds: 18 * 60 + 40,
    sessionTotalSeconds: 25 * 60,
    avatar: {
      gender: 'female',
      hairStyle: 'female_uniform',
      hairColor: '#4d362e',
      skinTone: 'fair',
      eyeColor: 'amber',
      faceStyle: 'calm',
      glasses: 'round',
      outfitStyle: 'female_uniform',
      outfitColor: '#ffffff',
      accentColor: '#f4ebe1'
    }
  },
  {
    id: 'bot-chenmo',
    name: '陈默',
    seatId: 'A4',
    bookTitle: '《建筑光线与空间诗学》',
    bookColor: '#365563',
    remainingSeconds: 11 * 60 + 25,
    sessionTotalSeconds: 25 * 60,
    avatar: {
      gender: 'male',
      hairStyle: 'male_uniform',
      hairColor: '#2b282e',
      skinTone: 'natural',
      eyeColor: 'brown',
      faceStyle: 'cool',
      glasses: 'square',
      outfitStyle: 'male_uniform',
      outfitColor: '#ffffff',
      accentColor: '#e7dfd3'
    }
  },
  {
    id: 'bot-suqing',
    name: '苏晴',
    seatId: 'B2',
    bookTitle: '《番茄钟高效深读指南》',
    bookColor: '#7a4b52',
    remainingSeconds: 22 * 60 + 10,
    sessionTotalSeconds: 25 * 60,
    avatar: {
      gender: 'female',
      hairStyle: 'female_longhair',
      hairColor: '#7a5238',
      skinTone: 'natural',
      eyeColor: 'green',
      faceStyle: 'smile',
      glasses: 'none',
      outfitStyle: 'female_casual',
      outfitColor: '#d4a59a',
      accentColor: '#faf5ec'
    }
  },
  {
    id: 'bot-zhouyu',
    name: '周宇',
    seatId: 'W2',
    bookTitle: '《城市漫步者手册》',
    bookColor: '#485a6f',
    remainingSeconds: 6 * 60 + 50,
    sessionTotalSeconds: 25 * 60,
    avatar: {
      gender: 'male',
      hairStyle: 'male_hoodie',
      hairColor: '#4d362e',
      skinTone: 'warm',
      eyeColor: 'blue',
      faceStyle: 'bright',
      glasses: 'none',
      outfitStyle: 'male_hoodie',
      outfitColor: '#7ca2bd',
      accentColor: '#ece7db'
    }
  },
  {
    id: 'bot-anran',
    name: '安然',
    seatId: 'W4',
    bookTitle: '《静谧时刻的画册》',
    bookColor: '#6a5377',
    remainingSeconds: 15 * 60 + 5,
    sessionTotalSeconds: 25 * 60,
    avatar: {
      gender: 'female',
      hairStyle: 'female_sporty',
      hairColor: '#547394',
      skinTone: 'fair',
      eyeColor: 'purple',
      faceStyle: 'cozy',
      glasses: 'half',
      outfitStyle: 'female_sporty',
      outfitColor: '#ffffff',
      accentColor: '#ece8f5'
    }
  }
];
