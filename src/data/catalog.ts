export interface ClcCategoryInfo {
  code: string;
  label: string;
  desc: string;
}

export const CLC_CATEGORIES: ClcCategoryInfo[] = [
  { code: 'I', label: 'I 文学', desc: '小说、诗歌、戏剧与世界古典文学' },
  { code: 'B', label: 'B 哲学宗教', desc: '中西哲学原典、伦理与思想随笔' },
  { code: 'D', label: 'D 政治法律', desc: '政论、社会契约与法理经典' },
  { code: 'E', label: 'E 军事', desc: '兵法典籍与军事理论' },
  { code: 'F', label: 'F 经济', desc: '古典政治经济学原著' },
  { code: 'K', label: 'K 历史地理', desc: '通史、列传与纪实文学' },
  { code: 'Q', label: 'Q 生物科学', desc: '博物学与自然科学奠基原典' },
  { code: 'T', label: 'T 工业技术', desc: '工艺工程、机械原理与技术史' }
];

/**
 * Formats a CLC-inspired library call number without leading zeros:
 * 1 category letter + 1..3 main digits + "." + 1..2 sub-digits (e.g., I561.2, T1.1, B2.1).
 */
export function formatCallNumber(letter: string, mainNum: number, subNum: number): string {
  const cleanLetter = (letter || 'I').trim().charAt(0).toUpperCase();
  const safeLetter = /[A-Z]/.test(cleanLetter) ? cleanLetter : 'I';
  const m = Math.max(1, Math.min(999, Math.trunc(mainNum)));
  const s = Math.max(1, Math.min(99, Math.trunc(subNum)));
  return `${safeLetter}${m}.${s}`;
}

export interface BayShelfScheme {
  categoryLetter: string;
  mainNum: number;
  subStart: number;
  subPerComp: number;
}

/**
 * Maps each physical bookshelf bay to a contiguous CLC-style call number progression
 * across its tiers and 3 compartments, staying synced with shelf edge plates & catalog terminal.
 */
export const BAY_CALL_SCHEMES: Record<string, BayShelfScheme> = {
  'WO-1': { categoryLetter: 'B', mainNum: 2, subStart: 1, subPerComp: 3 },
  'WO-2': { categoryLetter: 'I', mainNum: 313, subStart: 1, subPerComp: 3 },
  'WO-3': { categoryLetter: 'I', mainNum: 561, subStart: 1, subPerComp: 3 },
  'WO-4': { categoryLetter: 'I', mainNum: 565, subStart: 1, subPerComp: 3 },
  'WI-1': { categoryLetter: 'I', mainNum: 247, subStart: 1, subPerComp: 2 },
  'WI-2': { categoryLetter: 'I', mainNum: 313, subStart: 20, subPerComp: 2 },
  'WI-3': { categoryLetter: 'I', mainNum: 561, subStart: 20, subPerComp: 2 },
  'WI-4': { categoryLetter: 'I', mainNum: 565, subStart: 20, subPerComp: 2 },
  'EI-1': { categoryLetter: 'I', mainNum: 712, subStart: 1, subPerComp: 2 },
  'EI-2': { categoryLetter: 'I', mainNum: 516, subStart: 1, subPerComp: 2 },
  'EI-3': { categoryLetter: 'I', mainNum: 512, subStart: 1, subPerComp: 2 },
  'EI-4': { categoryLetter: 'I', mainNum: 14, subStart: 1, subPerComp: 2 },
  'EO-1': { categoryLetter: 'I', mainNum: 712, subStart: 30, subPerComp: 3 },
  'EO-2': { categoryLetter: 'B', mainNum: 516, subStart: 1, subPerComp: 3 },
  'EO-3': { categoryLetter: 'T', mainNum: 1, subStart: 1, subPerComp: 3 },
  'EO-4': { categoryLetter: 'K', mainNum: 204, subStart: 1, subPerComp: 3 }
};

/** Exact special compartments matching cross-disciplinary seed titles (E / Q / F / B). */
const COMPARTMENT_OVERRIDES: Record<string, string> = {
  'WO-1:0:3:0': 'E8.1–E8.3',
  'WI-3:0:2:1': 'Q11.1–Q11.3',
  'WI-3:1:3:0': 'F9.1–F9.3',
  'EI-4:0:4:1': 'B502.1–B502.3'
};

export function getCompartmentCallRange(
  bayId: string,
  faceIdx: number,
  tier0: number,
  col0: number,
  totalTiers = 5
): string {
  const override = COMPARTMENT_OVERRIDES[`${bayId}:${faceIdx}:${tier0}:${col0}`];
  if (override) return override;

  const scheme = BAY_CALL_SCHEMES[bayId] ?? {
    categoryLetter: 'I',
    mainNum: 1,
    subStart: 1,
    subPerComp: 2
  };
  // Top tier (eye level down) starts lower numbers cleanly, reading left-to-right top-to-bottom
  const readingRow = Math.max(0, totalTiers - 1 - tier0);
  const compLinearIdx = faceIdx * (totalTiers * 3) + readingRow * 3 + col0;
  const firstSub = Math.min(99, scheme.subStart + compLinearIdx * scheme.subPerComp);
  const lastSub = Math.min(99, firstSub + scheme.subPerComp - 1);
  const startCode = formatCallNumber(scheme.categoryLetter, scheme.mainNum, firstSub);
  if (lastSub <= firstSub) return startCode;
  return `${startCode}–${formatCallNumber(scheme.categoryLetter, scheme.mainNum, lastSub)}`;
}

export interface CatalogBookEntry {
  id: string;
  callNumber: string;
  categoryCode: string;
  titleOriginal: string;
  titleZh: string;
  authorOriginal: string;
  authorZh: string;
  countryZh: string;
  bayId: string;
  tier: number;
  compartment: number;
  faceIdx: number;
  shelfRange: string;
  sourceBytes: number;
  publicDomainNote: string;
}

interface SeedBookSpec {
  id: string;
  letter: string;
  mainNum: number;
  subNum: number;
  titleOriginal: string;
  titleZh: string;
  authorOriginal: string;
  authorZh: string;
  countryZh: string;
  bayId: string;
  faceIdx: number;
  tier: number;
  compartment: number;
  sourceBytes: number;
  publicDomainNote: string;
}

const RAW_SAMPLE_CATALOG: SeedBookSpec[] = [
  // 中国区（WI-1 / WO-1）
  {
    id: 'cat-hlm',
    letter: 'I',
    mainNum: 247,
    subNum: 1,
    titleOriginal: '红楼梦',
    titleZh: '红楼梦',
    authorOriginal: '曹雪芹',
    authorZh: '曹雪芹',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 2620257,
    publicDomainNote: '中文公版原著 · 无注释文本'
  },
  {
    id: 'cat-sgyy',
    letter: 'I',
    mainNum: 247,
    subNum: 2,
    titleOriginal: '三国演义',
    titleZh: '三国演义',
    authorOriginal: '罗贯中',
    authorZh: '罗贯中',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 1782945,
    publicDomainNote: '中文公版原著 · 无注释文本'
  },
  {
    id: 'cat-shz',
    letter: 'I',
    mainNum: 247,
    subNum: 4,
    titleOriginal: '水浒传',
    titleZh: '水浒传',
    authorOriginal: '施耐庵',
    authorZh: '施耐庵',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 2692797,
    publicDomainNote: '中文公版原著 · 无注释文本'
  },
  {
    id: 'cat-xyj',
    letter: 'I',
    mainNum: 247,
    subNum: 6,
    titleOriginal: '西游记',
    titleZh: '西游记',
    authorOriginal: '吴承恩',
    authorZh: '吴承恩',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 2158282,
    publicDomainNote: '中文公版原著 · 无注释文本'
  },
  {
    id: 'cat-nahan',
    letter: 'I',
    mainNum: 247,
    subNum: 9,
    titleOriginal: '呐喊',
    titleZh: '呐喊',
    authorOriginal: '鲁迅',
    authorZh: '鲁迅',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 4,
    compartment: 2,
    sourceBytes: 201822,
    publicDomainNote: '中文公版原著 · 1955年前'
  },
  {
    id: 'cat-ddj',
    letter: 'B',
    mainNum: 2,
    subNum: 1,
    titleOriginal: '道德经',
    titleZh: '道德经',
    authorOriginal: '老子',
    authorZh: '老子',
    countryZh: '中国',
    bayId: 'WO-1',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 28363,
    publicDomainNote: '古典哲学公版原文'
  },
  {
    id: 'cat-zhuangzi',
    letter: 'B',
    mainNum: 2,
    subNum: 4,
    titleOriginal: '庄子',
    titleZh: '庄子',
    authorOriginal: '庄周',
    authorZh: '庄周',
    countryZh: '中国',
    bayId: 'WO-1',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 251475,
    publicDomainNote: '古典哲学公版原文'
  },
  {
    id: 'cat-sunzi',
    letter: 'E',
    mainNum: 8,
    subNum: 1,
    titleOriginal: '孙子兵法',
    titleZh: '孙子兵法',
    authorOriginal: '孙武',
    authorZh: '孙武',
    countryZh: '中国',
    bayId: 'WO-1',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 31035,
    publicDomainNote: '公版古典兵法原著'
  },

  // 日本区（WO-2 / WI-2）
  {
    id: 'cat-kokoro',
    letter: 'I',
    mainNum: 313,
    subNum: 1,
    titleOriginal: 'こころ',
    titleZh: '心',
    authorOriginal: 'Natsume Soseki',
    authorZh: '夏目漱石',
    countryZh: '日本',
    bayId: 'WO-2',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 484334,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-wagahai',
    letter: 'I',
    mainNum: 313,
    subNum: 4,
    titleOriginal: '吾輩は猫である',
    titleZh: '我是猫',
    authorOriginal: 'Natsume Soseki',
    authorZh: '夏目漱石',
    countryZh: '日本',
    bayId: 'WO-2',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 958279,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-rashomon',
    letter: 'I',
    mainNum: 313,
    subNum: 7,
    titleOriginal: '羅生門',
    titleZh: '罗生门',
    authorOriginal: 'Akutagawa Ryunosuke',
    authorZh: '芥川龙之介',
    countryZh: '日本',
    bayId: 'WO-2',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 17169,
    publicDomainNote: '公版原文 · 待对接译本'
  },

  // 英国区（WO-3 / WI-3）
  {
    id: 'cat-hamlet',
    letter: 'I',
    mainNum: 561,
    subNum: 1,
    titleOriginal: 'Hamlet',
    titleZh: '哈姆雷特',
    authorOriginal: 'William Shakespeare',
    authorZh: '威廉·莎士比亚',
    countryZh: '英国',
    bayId: 'WO-3',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 180462,
    publicDomainNote: '英文公版原文 · 无标注底本'
  },
  {
    id: 'cat-pride',
    letter: 'I',
    mainNum: 561,
    subNum: 4,
    titleOriginal: 'Pride and Prejudice',
    titleZh: '傲慢与偏见',
    authorOriginal: 'Jane Austen',
    authorZh: '简·奥斯汀',
    countryZh: '英国',
    bayId: 'WO-3',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 734438,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-jane-eyre',
    letter: 'I',
    mainNum: 561,
    subNum: 7,
    titleOriginal: 'Jane Eyre',
    titleZh: '简·爱',
    authorOriginal: 'Charlotte Bronte',
    authorZh: '夏洛蒂·勃朗特',
    countryZh: '英国',
    bayId: 'WO-3',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 1043721,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-holmes',
    letter: 'I',
    mainNum: 561,
    subNum: 20,
    titleOriginal: 'The Adventures of Sherlock Holmes',
    titleZh: '福尔摩斯探案集',
    authorOriginal: 'Arthur Conan Doyle',
    authorZh: '阿瑟·柯南·道尔',
    countryZh: '英国',
    bayId: 'WI-3',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 575387,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-great-exp',
    letter: 'I',
    mainNum: 561,
    subNum: 22,
    titleOriginal: 'Great Expectations',
    titleZh: '远大前程',
    authorOriginal: 'Charles Dickens',
    authorZh: '查尔斯·狄更斯',
    countryZh: '英国',
    bayId: 'WI-3',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 1017666,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-species',
    letter: 'Q',
    mainNum: 11,
    subNum: 1,
    titleOriginal: 'On the Origin of Species',
    titleZh: '物种起源',
    authorOriginal: 'Charles Darwin',
    authorZh: '查尔斯·达尔文',
    countryZh: '英国',
    bayId: 'WI-3',
    faceIdx: 0,
    tier: 3,
    compartment: 2,
    sourceBytes: 933972,
    publicDomainNote: '自然科学公版原文 · 1955年前'
  },
  {
    id: 'cat-wealth',
    letter: 'F',
    mainNum: 9,
    subNum: 1,
    titleOriginal: 'The Wealth of Nations',
    titleZh: '国富论',
    authorOriginal: 'Adam Smith',
    authorZh: '亚当·斯密',
    countryZh: '英国',
    bayId: 'WI-3',
    faceIdx: 1,
    tier: 4,
    compartment: 1,
    sourceBytes: 2222172,
    publicDomainNote: '经济学公版原文 · 1955年前'
  },

  // 法国区（WO-4 / WI-4）
  {
    id: 'cat-miserables',
    letter: 'I',
    mainNum: 565,
    subNum: 1,
    titleOriginal: 'Les Miserables',
    titleZh: '悲惨世界',
    authorOriginal: 'Victor Hugo',
    authorZh: '维克多·雨果',
    countryZh: '法国',
    bayId: 'WO-4',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 3269398,
    publicDomainNote: '公版原文 · 长篇巨著厚度示范'
  },
  {
    id: 'cat-monte-cristo',
    letter: 'I',
    mainNum: 565,
    subNum: 4,
    titleOriginal: 'The Count of Monte Cristo',
    titleZh: '基督山伯爵',
    authorOriginal: 'Alexandre Dumas',
    authorZh: '大仲马',
    countryZh: '法国',
    bayId: 'WO-4',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 2702599,
    publicDomainNote: '公版原文 · 1955年前'
  },
  {
    id: 'cat-bovary',
    letter: 'I',
    mainNum: 565,
    subNum: 20,
    titleOriginal: 'Madame Bovary',
    titleZh: '包法利夫人',
    authorOriginal: 'Gustave Flaubert',
    authorZh: '居斯塔夫·福楼拜',
    countryZh: '法国',
    bayId: 'WI-4',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 661510,
    publicDomainNote: '公版原文 · 1955年前'
  },
  {
    id: 'cat-leagues',
    letter: 'I',
    mainNum: 565,
    subNum: 22,
    titleOriginal: 'Twenty Thousand Leagues Under the Sea',
    titleZh: '海底两万里',
    authorOriginal: 'Jules Verne',
    authorZh: '儒勒·凡尔纳',
    countryZh: '法国',
    bayId: 'WI-4',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 605916,
    publicDomainNote: '公版原文 · 1955年前'
  },

  // 美国区（EI-1 / EO-1）
  {
    id: 'cat-gatsby',
    letter: 'I',
    mainNum: 712,
    subNum: 1,
    titleOriginal: 'The Great Gatsby',
    titleZh: '了不起的盖茨比',
    authorOriginal: 'F. Scott Fitzgerald',
    authorZh: '弗·斯科特·菲茨杰拉德',
    countryZh: '美国',
    bayId: 'EI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 279603,
    publicDomainNote: '英文公版原文 · 1955年前作者'
  },
  {
    id: 'cat-mobydick',
    letter: 'I',
    mainNum: 712,
    subNum: 3,
    titleOriginal: 'Moby-Dick',
    titleZh: '白鲸',
    authorOriginal: 'Herman Melville',
    authorZh: '赫尔曼·梅尔维尔',
    countryZh: '美国',
    bayId: 'EI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 1233492,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-walden',
    letter: 'I',
    mainNum: 712,
    subNum: 5,
    titleOriginal: 'Walden',
    titleZh: '瓦尔登湖',
    authorOriginal: 'Henry David Thoreau',
    authorZh: '亨利·戴维·梭罗',
    countryZh: '美国',
    bayId: 'EI-1',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 635800,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-leaves',
    letter: 'I',
    mainNum: 712,
    subNum: 30,
    titleOriginal: 'Leaves of Grass',
    titleZh: '草叶集',
    authorOriginal: 'Walt Whitman',
    authorZh: '沃尔特·惠特曼',
    countryZh: '美国',
    bayId: 'EO-1',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 742866,
    publicDomainNote: '英文公版原文 · 1955年前'
  },

  // 德语区（EI-2 / EO-2）
  {
    id: 'cat-verwandlung',
    letter: 'I',
    mainNum: 516,
    subNum: 1,
    titleOriginal: 'Die Verwandlung / The Metamorphosis',
    titleZh: '变形记',
    authorOriginal: 'Franz Kafka',
    authorZh: '弗朗茨·卡夫卡',
    countryZh: '德语区',
    bayId: 'EI-2',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 123998,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-faust',
    letter: 'I',
    mainNum: 516,
    subNum: 3,
    titleOriginal: 'Faust (Part 1)',
    titleZh: '浮士德（第一部）',
    authorOriginal: 'Johann Wolfgang von Goethe',
    authorZh: '约翰·沃尔夫冈·冯·歌德',
    countryZh: '德语区',
    bayId: 'EI-2',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 228824,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-zarathustra',
    letter: 'B',
    mainNum: 516,
    subNum: 1,
    titleOriginal: 'Thus Spoke Zarathustra',
    titleZh: '查拉图斯特拉如是说',
    authorOriginal: 'Friedrich Nietzsche',
    authorZh: '弗里德里希·尼采',
    countryZh: '德语区',
    bayId: 'EO-2',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 644630,
    publicDomainNote: '哲学公版原文 · 1955年前'
  },

  // 俄国区（EI-3）
  {
    id: 'cat-war-peace',
    letter: 'I',
    mainNum: 512,
    subNum: 1,
    titleOriginal: 'War and Peace',
    titleZh: '战争与和平',
    authorOriginal: 'Leo Tolstoy',
    authorZh: '列夫·托尔斯泰',
    countryZh: '俄国',
    bayId: 'EI-3',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 3269785,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-crime',
    letter: 'I',
    mainNum: 512,
    subNum: 3,
    titleOriginal: 'Crime and Punishment',
    titleZh: '罪与罚',
    authorOriginal: 'Fyodor Dostoevsky',
    authorZh: '费奥多尔·陀思妥耶夫斯基',
    countryZh: '俄国',
    bayId: 'EI-3',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 1160190,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-anna',
    letter: 'I',
    mainNum: 512,
    subNum: 5,
    titleOriginal: 'Anna Karenina',
    titleZh: '安娜·卡列尼娜',
    authorOriginal: 'Leo Tolstoy',
    authorZh: '列夫·托尔斯泰',
    countryZh: '俄国',
    bayId: 'EI-3',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 2007982,
    publicDomainNote: '公版原文 · 1955年前作者'
  },

  // 古希腊罗马与诸国（EI-4）
  {
    id: 'cat-odyssey',
    letter: 'I',
    mainNum: 14,
    subNum: 1,
    titleOriginal: 'The Odyssey',
    titleZh: '奥德赛',
    authorOriginal: 'Homer',
    authorZh: '荷马',
    countryZh: '古希腊罗马与世界',
    bayId: 'EI-4',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 685738,
    publicDomainNote: '古典史诗公版原文'
  },
  {
    id: 'cat-republic',
    letter: 'B',
    mainNum: 502,
    subNum: 1,
    titleOriginal: 'The Republic',
    titleZh: '理想国',
    authorOriginal: 'Plato',
    authorZh: '柏拉图',
    countryZh: '古希腊罗马与世界',
    bayId: 'EI-4',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 1199757,
    publicDomainNote: '古典哲学公版原文'
  },
  {
    id: 'cat-divine-comedy',
    letter: 'I',
    mainNum: 14,
    subNum: 5,
    titleOriginal: 'The Divine Comedy',
    titleZh: '神曲',
    authorOriginal: 'Dante Alighieri',
    authorZh: '但丁',
    countryZh: '古希腊罗马与世界',
    bayId: 'EI-4',
    faceIdx: 0,
    tier: 5,
    compartment: 3,
    sourceBytes: 621280,
    publicDomainNote: '欧洲古典诗集公版原文'
  },

  // 工业技术与科学史专架（EO-3 / EO-4）
  {
    id: 'cat-tiangong',
    letter: 'T',
    mainNum: 1,
    subNum: 1,
    titleOriginal: '天工开物',
    titleZh: '天工开物',
    authorOriginal: '宋应星',
    authorZh: '宋应星',
    countryZh: '中国',
    bayId: 'EO-3',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 245000,
    publicDomainNote: '中图法 T 类工业技术典籍示例'
  },
  {
    id: 'cat-kinematics',
    letter: 'T',
    mainNum: 1,
    subNum: 4,
    titleOriginal: 'The Kinematics of Machinery',
    titleZh: '机械运动学纲要',
    authorOriginal: 'Franz Reuleaux',
    authorZh: '弗朗茨·勒洛',
    countryZh: '德语区',
    bayId: 'EO-3',
    faceIdx: 0,
    tier: 5,
    compartment: 2,
    sourceBytes: 512000,
    publicDomainNote: '1955年前公版工业技术英文原文示例'
  },
  {
    id: 'cat-shiji',
    letter: 'K',
    mainNum: 204,
    subNum: 2,
    titleOriginal: '史记（名篇列传合集）',
    titleZh: '史记（名篇列传合集）',
    authorOriginal: '司马迁',
    authorZh: '司马迁',
    countryZh: '中国',
    bayId: 'EO-4',
    faceIdx: 0,
    tier: 5,
    compartment: 1,
    sourceBytes: 229914,
    publicDomainNote: 'K 类历史公版原典'
  },

  // 视线平齐层（第 3–4 层）精选馆藏书目，走近书架即可平视辨识书脊
  {
    id: 'cat-lunyu',
    letter: 'B',
    mainNum: 2,
    subNum: 19,
    titleOriginal: '论语',
    titleZh: '论语',
    authorOriginal: '孔子弟子',
    authorZh: '孔子弟子',
    countryZh: '中国',
    bayId: 'WO-1',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 42800,
    publicDomainNote: '古典哲学公版原文'
  },
  {
    id: 'cat-tangshi',
    letter: 'I',
    mainNum: 247,
    subNum: 13,
    titleOriginal: '唐诗三百首',
    titleZh: '唐诗三百首',
    authorOriginal: '蘅塘退士',
    authorZh: '蘅塘退士',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 124500,
    publicDomainNote: '中文公版诗歌选本'
  },
  {
    id: 'cat-caigentan',
    letter: 'I',
    mainNum: 247,
    subNum: 15,
    titleOriginal: '菜根谭',
    titleZh: '菜根谭',
    authorOriginal: '洪应明',
    authorZh: '洪应明',
    countryZh: '中国',
    bayId: 'WI-1',
    faceIdx: 0,
    tier: 3,
    compartment: 2,
    sourceBytes: 68400,
    publicDomainNote: '中文公版随笔典籍'
  },
  {
    id: 'cat-makura',
    letter: 'I',
    mainNum: 313,
    subNum: 19,
    titleOriginal: '枕草子',
    titleZh: '枕草子',
    authorOriginal: 'Sei Shonagon',
    authorZh: '清少纳言',
    countryZh: '日本',
    bayId: 'WO-2',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 342000,
    publicDomainNote: '日本古典随笔公版原文'
  },
  {
    id: 'cat-botchan',
    letter: 'I',
    mainNum: 313,
    subNum: 26,
    titleOriginal: '坊っちゃん',
    titleZh: '少爷',
    authorOriginal: 'Natsume Soseki',
    authorZh: '夏目漱石',
    countryZh: '日本',
    bayId: 'WI-2',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 256000,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-tale-two-cities',
    letter: 'I',
    mainNum: 561,
    subNum: 19,
    titleOriginal: 'A Tale of Two Cities',
    titleZh: '双城记',
    authorOriginal: 'Charles Dickens',
    authorZh: '查尔斯·狄更斯',
    countryZh: '英国',
    bayId: 'WO-3',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 792000,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-emma',
    letter: 'I',
    mainNum: 561,
    subNum: 28,
    titleOriginal: 'Emma',
    titleZh: '爱玛',
    authorOriginal: 'Jane Austen',
    authorZh: '简·奥斯汀',
    countryZh: '英国',
    bayId: 'WI-3',
    faceIdx: 0,
    tier: 4,
    compartment: 2,
    sourceBytes: 894000,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-musketeers',
    letter: 'I',
    mainNum: 565,
    subNum: 19,
    titleOriginal: 'The Three Musketeers',
    titleZh: '三个火枪手',
    authorOriginal: 'Alexandre Dumas',
    authorZh: '大仲马',
    countryZh: '法国',
    bayId: 'WO-4',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 1320000,
    publicDomainNote: '公版原文 · 1955年前'
  },
  {
    id: 'cat-little-prince',
    letter: 'I',
    mainNum: 565,
    subNum: 26,
    titleOriginal: 'Le Petit Prince',
    titleZh: '小王子',
    authorOriginal: 'Antoine de Saint-Exupery',
    authorZh: '圣埃克苏佩里',
    countryZh: '法国',
    bayId: 'WI-4',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 112000,
    publicDomainNote: '公版经典 · 1955年前'
  },
  {
    id: 'cat-call-wild',
    letter: 'I',
    mainNum: 712,
    subNum: 13,
    titleOriginal: 'The Call of the Wild',
    titleZh: '野性的呼唤',
    authorOriginal: 'Jack London',
    authorZh: '杰克·伦敦',
    countryZh: '美国',
    bayId: 'EI-1',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 184000,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-huck-finn',
    letter: 'I',
    mainNum: 712,
    subNum: 39,
    titleOriginal: 'Adventures of Huckleberry Finn',
    titleZh: '哈克贝利·费恩历险记',
    authorOriginal: 'Mark Twain',
    authorZh: '马克·吐温',
    countryZh: '美国',
    bayId: 'EO-1',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 615000,
    publicDomainNote: '英文公版原文 · 1955年前'
  },
  {
    id: 'cat-siddhartha',
    letter: 'I',
    mainNum: 516,
    subNum: 13,
    titleOriginal: 'Siddhartha',
    titleZh: '悉达多',
    authorOriginal: 'Hermann Hesse',
    authorZh: '赫尔曼·黑塞',
    countryZh: '德语区',
    bayId: 'EI-2',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 224000,
    publicDomainNote: '公版原文 · 德语文学经典'
  },
  {
    id: 'cat-critique',
    letter: 'B',
    mainNum: 516,
    subNum: 10,
    titleOriginal: 'Critique of Pure Reason',
    titleZh: '纯粹理性批判',
    authorOriginal: 'Immanuel Kant',
    authorZh: '伊曼努尔·康德',
    countryZh: '德语区',
    bayId: 'EO-2',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 1295000,
    publicDomainNote: '哲学公版原文 · 1955年前'
  },
  {
    id: 'cat-karamazov',
    letter: 'I',
    mainNum: 512,
    subNum: 13,
    titleOriginal: 'The Brothers Karamazov',
    titleZh: '卡拉马佐夫兄弟',
    authorOriginal: 'Fyodor Dostoevsky',
    authorZh: '陀思妥耶夫斯基',
    countryZh: '俄国',
    bayId: 'EI-3',
    faceIdx: 0,
    tier: 3,
    compartment: 1,
    sourceBytes: 1980000,
    publicDomainNote: '公版原文 · 1955年前作者'
  },
  {
    id: 'cat-iliad',
    letter: 'I',
    mainNum: 14,
    subNum: 7,
    titleOriginal: 'The Iliad',
    titleZh: '伊利亚特',
    authorOriginal: 'Homer',
    authorZh: '荷马',
    countryZh: '古希腊罗马与世界',
    bayId: 'EI-4',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 845000,
    publicDomainNote: '古典史诗公版原文'
  },
  {
    id: 'cat-principia',
    letter: 'T',
    mainNum: 1,
    subNum: 10,
    titleOriginal: 'Principia Mathematica',
    titleZh: '自然哲学的数学原理',
    authorOriginal: 'Isaac Newton',
    authorZh: '艾萨克·牛顿',
    countryZh: '英国',
    bayId: 'EO-3',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 912000,
    publicDomainNote: '科学史经典公版原文'
  },
  {
    id: 'cat-zizhi',
    letter: 'K',
    mainNum: 204,
    subNum: 10,
    titleOriginal: '资治通鉴（精选卷）',
    titleZh: '资治通鉴（精选卷）',
    authorOriginal: '司马光',
    authorZh: '司马光',
    countryZh: '中国',
    bayId: 'EO-4',
    faceIdx: 0,
    tier: 4,
    compartment: 1,
    sourceBytes: 1120000,
    publicDomainNote: 'K 类历史公版原典'
  }
];

export const INITIAL_CATALOG_BOOKS: CatalogBookEntry[] = RAW_SAMPLE_CATALOG.map((item) => ({
  id: item.id,
  callNumber: formatCallNumber(item.letter, item.mainNum, item.subNum),
  categoryCode: item.letter,
  titleOriginal: item.titleOriginal,
  titleZh: item.titleZh,
  authorOriginal: item.authorOriginal,
  authorZh: item.authorZh,
  countryZh: item.countryZh,
  bayId: item.bayId,
  tier: item.tier,
  compartment: item.compartment,
  faceIdx: item.faceIdx,
  shelfRange: getCompartmentCallRange(item.bayId, item.faceIdx, item.tier - 1, item.compartment - 1),
  sourceBytes: item.sourceBytes,
  publicDomainNote: item.publicDomainNote
}));
