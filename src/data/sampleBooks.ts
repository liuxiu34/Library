import type { BookRecord, BookWallpaper } from '../types/room';

interface WallpaperSpec {
  id: string;
  name: string;
  role: 'cover' | 'backdrop' | 'page';
  palette: [string, string, string];
  motif: 'forest' | 'sunlight' | 'arch' | 'desk' | 'horizon' | 'geometric';
  caption: string;
}

async function renderArtWallpaper(spec: WallpaperSpec): Promise<BookWallpaper> {
  const width = 1024;
  const height = 640;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const [c1, c2, c3] = spec.palette;
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.55, c2);
    grad.addColorStop(1, c3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle paper grain / soft glow
    const radial = ctx.createRadialGradient(width * 0.72, height * 0.25, 20, width * 0.72, height * 0.25, 420);
    radial.addColorStop(0, 'rgba(255, 245, 224, 0.42)');
    radial.addColorStop(1, 'rgba(255, 245, 224, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    if (spec.motif === 'forest') {
      ctx.fillStyle = 'rgba(20, 38, 30, 0.28)';
      for (let i = 0; i < 5; i++) {
        const yBase = 360 + i * 56;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 64) {
          const ridge = Math.sin(x * 0.008 + i * 1.4) * 28 + Math.cos(x * 0.019 + i) * 14;
          ctx.lineTo(x, yBase + ridge);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();
      }
    } else if (spec.motif === 'arch') {
      ctx.strokeStyle = 'rgba(255, 248, 236, 0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const cx = 190 + i * 215;
        ctx.beginPath();
        ctx.arc(cx, 290, 78, Math.PI, 0);
        ctx.lineTo(cx + 78, 560);
        ctx.moveTo(cx - 78, 290);
        ctx.lineTo(cx - 78, 560);
        ctx.stroke();
      }
    } else if (spec.motif === 'sunlight') {
      ctx.fillStyle = 'rgba(255, 242, 204, 0.16)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(140 + i * 150, 0);
        ctx.lineTo(240 + i * 150, 0);
        ctx.lineTo(440 + i * 150, height);
        ctx.lineTo(290 + i * 150, height);
        ctx.closePath();
        ctx.fill();
      }
    } else if (spec.motif === 'desk') {
      ctx.fillStyle = 'rgba(255, 236, 199, 0.16)';
      ctx.fillRect(120, 440, 784, 24);
      ctx.beginPath();
      ctx.arc(330, 320, 88, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.36)';
      ctx.lineWidth = 2;
      ctx.strokeRect(480, 290, 220, 145);
    } else if (spec.motif === 'horizon') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(512, 340, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(18, 26, 38, 0.32)';
      ctx.fillRect(0, 380, width, 260);
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        ctx.strokeRect(140 + i * 26, 100 + i * 18, 744 - i * 52, 440 - i * 36);
      }
    }

    // Minimal editorial caption watermark
    ctx.fillStyle = 'rgba(255, 250, 240, 0.85)';
    ctx.font = '600 28px Georgia, "Noto Serif SC", serif';
    ctx.fillText(spec.caption, 64, height - 64);
    ctx.fillStyle = 'rgba(255, 250, 240, 0.52)';
    ctx.font = '400 15px system-ui, sans-serif';
    ctx.fillText(`BOOK WALLPAPER · ${spec.name.toUpperCase()}`, 64, height - 34);
  }

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob(
      (b) => resolve(b ?? new Blob([''], { type: 'image/png' })),
      'image/webp',
      0.86
    );
  });

  return {
    id: spec.id,
    name: spec.name,
    role: spec.role,
    mimeType: blob.type || 'image/webp',
    sizeBytes: blob.size,
    blob
  };
}

export async function createInitialSampleBooks(): Promise<BookRecord[]> {
  const specs: Array<{
    id: string;
    title: string;
    author: string;
    coverColor: string;
    sourceType: BookRecord['sourceType'];
    chapters: BookRecord['chapters'];
    wallpapers: WallpaperSpec[];
  }> = [
    {
      id: 'sample-forest-notes',
      title: '林间笔记：数字时代的精神栖息地',
      author: '沈清秋',
      coverColor: '#3f6a58',
      sourceType: 'sample',
      chapters: [
        {
          title: '第一章 · 为什么我们需要一间共同的阅览室',
          content: `午后三点半的阳光总爱斜斜地穿过高窗，落在原木长桌的边缘。

很多人以为阅读是一件纯粹孤立的事，只要一块屏幕、一副降噪耳机，便足够构筑精神的庇护所。然而当你真正走进一间安静的阅览室，看到斜对面也有人正低头翻页，台灯在他手背上投下一圈暖黄色的光晕，那种“各自专注却彼此陪伴”的场域感，是任何单机阅读器都无法替代的。

这里的座位有限，阅读的时长也有限。正因为时间有界，落座的那一刻才更像一场温柔的约定：把繁杂的通知暂时关在门外，给自己留出二十分钟，专心读完眼前的几页文字。`
        },
        {
          title: '第二章 · 光线、木纹与纸页的节奏',
          content: `在建筑空间里，光线从来不只是照明工具，它也是时间的刻度。

当桌角的铜制台灯亮起，说明有人开始了新一轮的沉思；当窗景席位的日光渐渐转向柔和的琥珀色，整座阅览室会自然地放慢呼吸。我们为每一本书保留了多张氛围壁纸——它们就像实体书的环衬、扉页与插画，在翻动文字时，悄悄替读者维持住一份视觉上的安定。

如果你导入了自己珍藏的长篇小说或图文画册，不妨也挑两三张契合心境的壁纸一并存入本地书架。当它们随着阅读界面展开时，书桌与世界仿佛也跟着安静下来。`
        },
        {
          title: '第三章 · 有限时长里的深读契约',
          content: `有限的阅读时间，并不是催促，而是一种提醒。

当倒计时归零、轻轻响起一声提示音时，不妨合上书页起身走动几步：看看窗外，活动一下肩膀，把温热的座位让给下一位走进阅览室的同伴。下一次重新选座时，或许你会发现自己对同一段文字，又生出了新的理解。`
        }
      ],
      wallpapers: [
        {
          id: 'wp-forest-1',
          name: '封面 · 晨雾林影',
          role: 'cover',
          palette: ['#1e382e', '#345e4c', '#7fa184'],
          motif: 'forest',
          caption: '林间笔记 · 精神栖息地'
        },
        {
          id: 'wp-forest-2',
          name: '壁纸 · 午后窗棂',
          role: 'backdrop',
          palette: ['#283b34', '#4d6a56', '#c6b187'],
          motif: 'sunlight',
          caption: '斜阳穿过阅览室高窗'
        },
        {
          id: 'wp-forest-3',
          name: '插画 · 静读木桌',
          role: 'page',
          palette: ['#2c251f', '#5b4636', '#b8946a'],
          motif: 'desk',
          caption: '一盏暖灯，二十分钟宁静'
        }
      ]
    },
    {
      id: 'sample-arch-light',
      title: '建筑光线与空间诗学',
      author: '周砚白',
      coverColor: '#365563',
      sourceType: 'sample',
      chapters: [
        {
          title: '01 · 拱券与天光的比例',
          content: `一座让人愿意坐下来读完一本书的空间，必定懂得如何妥善安放人的视线。

过低的吊顶会令人感到局促，而空旷无边界的大厅又容易让人失去安全感。因此，理想的阅览室常常在开敞的中央长桌之外，贴着北侧或东侧高窗布置一排独立窗景席：身后是厚实稳重的书架墙，面前则是开阔而克制的自然采光。

人在这样的位置坐下时，既能感受到空间的纵深，又不必担心视线被打扰。`
        },
        {
          title: '02 · 视角与距离的尺度',
          content: `在三维数字空间里构建阅览室时，最微妙的挑战往往不是桌椅的尺寸，而是“眼睛所在的位置”。

第一人称视角带来极强的在场感——你推门而入，目光掠过一排排绿灯亮起的空座，再缓缓落座到书桌前；而第三人称视角则像一位温和的旁观者，让你看见自己的身影融在整座图书馆的秩序里，与远处的同好共享同一片光影。

好的空间设计，应当允许这两种目光自由切换，而不让操作成为负担。`
        }
      ],
      wallpapers: [
        {
          id: 'wp-arch-1',
          name: '封面 · 穹顶拱廊',
          role: 'cover',
          palette: ['#1e2e3a', '#355367', '#8da7b8'],
          motif: 'arch',
          caption: '建筑光线与空间诗学'
        },
        {
          id: 'wp-arch-2',
          name: '壁纸 · 光束纵深',
          role: 'backdrop',
          palette: ['#232f3d', '#495f75', '#d9c5a0'],
          motif: 'sunlight',
          caption: '结构与光影的对话'
        },
        {
          id: 'wp-arch-3',
          name: '壁纸 · 几何秩序',
          role: 'page',
          palette: ['#24343f', '#3c586b', '#7591a1'],
          motif: 'geometric',
          caption: '空间尺度的黄金比例'
        },
        {
          id: 'wp-arch-4',
          name: '壁纸 · 暮色地平线',
          role: 'page',
          palette: ['#25283d', '#544e6e', '#c99789'],
          motif: 'horizon',
          caption: '傍晚阅览室的静谧时刻'
        }
      ]
    },
    {
      id: 'sample-pomodoro-guide',
      title: '番茄钟高效深读指南',
      author: '陆知行',
      coverColor: '#7a4b52',
      sourceType: 'sample',
      chapters: [
        {
          title: '方法一 · 把阅读拆分成可完成的时段',
          content: `很多读书计划半途而废，并不是因为书太难，而是因为每次打开书之前，大脑都默认“我要读很久”从而产生拖延。

把单次座位使用时间限定在 25 分钟，恰恰能消解这种心理压力：
1. 入座前先明确今天要读的书与目标章节；
2. 坐下后立刻开启计时，期间不频繁切出查找无关信息；
3. 计时结束后果断停笔离座，让思绪在短休中自然沉淀。

在公共线上自习室里，这种有始有终的节奏，也会通过周围同样专注的身影互相强化。`
        },
        {
          title: '方法二 · 图文并茂与本地书库管理',
          content: `如果一本书附带了多张封面壁纸或插图页面，在移动端或网页端往往会占据可观的存储空间。

在本原型中，你导入的书籍正文与多张高清壁纸均会持久化保存在浏览器的 IndexedDB 独立存储空间内（而非受限的 5MB LocalStorage），并支持在导入时按需开启 WebP 智能压缩，在画质与本地体积之间取得优雅的平衡。`
        }
      ],
      wallpapers: [
        {
          id: 'wp-pomo-1',
          name: '封面 · 暖灯书案',
          role: 'cover',
          palette: ['#4b282f', '#7a4650', '#cfa08d'],
          motif: 'desk',
          caption: '番茄钟高效深读指南'
        },
        {
          id: 'wp-pomo-2',
          name: '壁纸 · 静夜琥珀',
          role: 'backdrop',
          palette: ['#2e1f27', '#5a3a45', '#b9896c'],
          motif: 'horizon',
          caption: '专注 25 分钟，收获清晰思考'
        },
        {
          id: 'wp-pomo-3',
          name: '壁纸 · 极简框线',
          role: 'page',
          palette: ['#3b2c32', '#624751', '#a58a84'],
          motif: 'geometric',
          caption: '节奏与留白的艺术'
        }
      ]
    }
  ];

  const books: BookRecord[] = [];
  for (const spec of specs) {
    const wallpapers = await Promise.all(spec.wallpapers.map(renderArtWallpaper));
    const textBytes = spec.chapters.reduce((acc, ch) => acc + ch.title.length * 2 + ch.content.length * 2, 0);
    const wallpaperBytes = wallpapers.reduce((acc, w) => acc + w.sizeBytes, 0);
    books.push({
      id: spec.id,
      title: spec.title,
      author: spec.author,
      coverColor: spec.coverColor,
      sourceType: spec.sourceType,
      chapters: spec.chapters,
      wallpapers,
      totalBytes: textBytes + wallpaperBytes,
      createdAt: Date.now()
    });
  }
  return books;
}
