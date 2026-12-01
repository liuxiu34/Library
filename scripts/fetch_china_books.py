#!/usr/bin/env python3
"""Fetch, clean, and format Chinese public-domain classics into books/中国/."""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect_public_domain_books import (
    BOOKS_DIR,
    clean_gutenberg_text,
    count_chapters,
    fetch_gutenberg_txt,
    fetch_wikisource_links,
    fetch_wikisource_page,
    write_utf8,
)

CHINA_DIR = BOOKS_DIR / "中国"


def format_gutenberg_chinese(raw: str, title: str, author: str, pg_id: int) -> str:
    text = clean_gutenberg_text(raw, unwrap_lines=False)
    lines = [ln.strip() for ln in text.split("\n")]
    out_lines: list[str] = []
    for ln in lines:
        if not ln:
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
            continue
        # Ensure chapter headings like "第一回 ..." or "第1章 ..." stand on their own
        # For 呐喊 / 朝花夕拾, short standalone titles can be prefixed with '# ' if not matching 第...
        out_lines.append(ln)
    body = "\n".join(out_lines).strip()
    header = f"# {title}\n\n作者：{author}\n来源：Project Gutenberg #{pg_id}（公有领域 / Public Domain）\n\n"
    return header + body


def format_nahuan_or_zhaohua(raw: str, title: str, author: str, pg_id: int, known_titles: set[str]) -> str:
    text = clean_gutenberg_text(raw, unwrap_lines=False)
    lines = [ln.strip() for ln in text.split("\n")]
    out_lines: list[str] = []
    for ln in lines:
        if ln in known_titles:
            out_lines.append(f"# {ln}")
        elif ln:
            out_lines.append(ln)
        else:
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
    body = "\n".join(out_lines).strip()
    header = f"# {title}\n\n作者：{author}\n来源：Project Gutenberg #{pg_id}（公有领域 / Public Domain）\n\n"
    return header + body


def fetch_subpage_book(
    out_name: str,
    title: str,
    author: str,
    pages: list[tuple[str, str]],
    source_note: str,
) -> None:
    out_path = CHINA_DIR / f"{out_name}.txt"
    if out_path.exists():
        print(f"[SKIP] {out_name}.txt already exists")
        return
    parts: list[str] = [f"# {title}\n\n作者：{author}\n来源：{source_note}（公有领域 / Public Domain）"]
    for heading, ws_page in pages:
        try:
            content = fetch_wikisource_page(ws_page, lang="zh", variant="zh-cn")
            if content:
                parts.append(f"{heading}\n\n{content}")
        except Exception as e:
            print(f"  [WARN] {ws_page}: {e}")
    full_text = "\n\n".join(parts)
    write_utf8(out_path, full_text)
    print(f"[OK] {out_name}.txt ({len(full_text):,} chars, {count_chapters(full_text)} chapters)")


def fetch_single_page_book(
    out_name: str,
    title: str,
    author: str,
    ws_page: str,
    chapter_mode: str = "auto",
) -> None:
    out_path = CHINA_DIR / f"{out_name}.txt"
    if out_path.exists():
        print(f"[SKIP] {out_name}.txt already exists")
        return
    try:
        content = fetch_wikisource_page(ws_page, lang="zh", variant="zh-cn")
    except Exception as e:
        print(f"[FAIL] {out_name}: {e}")
        return

    if chapter_mode == "daodejing":
        # Convert standalone chapter numbers like "1" or "第一章"
        content = re.sub(r"(?m)^([一二三四五六七八九十百]+|[0-9]+)$", r"## 第\1章", content)
    elif chapter_mode == "cihua":
        # Numbered paragraphs in 人间词话: split into sections every ~15 items or by heading
        content = re.sub(r"(?m)^([一二三四五六七八九十百]+)、", r"## 第\1则\n\n", content)
        if count_chapters(content) < 2:
            paras = [p.strip() for p in content.split("\n\n") if p.strip()]
            grouped = []
            for idx in range(0, len(paras), 12):
                grouped.append(f"## 第{idx // 12 + 1}部分\n\n" + "\n\n".join(paras[idx : idx + 12]))
            content = "\n\n".join(grouped)

    header = f"# {title}\n\n作者：{author}\n来源：中文维基文库《{ws_page}》（公有领域 / Public Domain）"
    full_text = f"{header}\n\n{content}"
    write_utf8(out_path, full_text)
    print(f"[OK] {out_name}.txt ({len(full_text):,} chars, {count_chapters(full_text)} chapters)")


def main() -> None:
    CHINA_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Gutenberg Chinese books
    if not (CHINA_DIR / "红楼梦.txt").exists():
        print("Fetching 红楼梦 (Gutenberg #30671)...")
        raw = fetch_gutenberg_txt(30671)
        txt = format_gutenberg_chinese(raw, "红楼梦", "曹雪芹（约 1764 年逝世）", 30671)
        write_utf8(CHINA_DIR / "红楼梦.txt", txt)
        print(f"[OK] 红楼梦.txt ({len(txt):,} chars, {count_chapters(txt)} chapters)")

    if not (CHINA_DIR / "呐喊.txt").exists():
        print("Fetching 呐喊 (Gutenberg #27045)...")
        raw = fetch_gutenberg_txt(27045)
        nahuan_titles = {
            "自序", "狂人日记", "孔乙己", "药", "明天", "一件小事", "头发的故事",
            "风波", "故乡", "阿Q正传", "端午节", "白光", "兔和猫", "鸭的喜剧", "社戏",
        }
        txt = format_nahuan_or_zhaohua(raw, "呐喊", "鲁迅（1936 年逝世）", 27045, nahuan_titles)
        write_utf8(CHINA_DIR / "呐喊.txt", txt)
        print(f"[OK] 呐喊.txt ({len(txt):,} chars, {count_chapters(txt)} chapters)")

    if not (CHINA_DIR / "朝花夕拾.txt").exists():
        print("Fetching 朝花夕拾 (Gutenberg #25271)...")
        raw = fetch_gutenberg_txt(25271)
        zhaohua_titles = {
            "小引", "狗·猫·鼠", "阿长与《山海经》", "《二十四孝图》", "五猖会",
            "无常", "从百草园到三味书屋", "父亲的病", "琐记", "藤野先生", "范爱农", "后记",
        }
        txt = format_nahuan_or_zhaohua(raw, "朝花夕拾", "鲁迅（1936 年逝世）", 25271, zhaohua_titles)
        write_utf8(CHINA_DIR / "朝花夕拾.txt", txt)
        print(f"[OK] 朝花夕拾.txt ({len(txt):,} chars, {count_chapters(txt)} chapters)")

    # 2. 浮生六记（仅前四卷原稿，剔除卷五卷六伪作）
    fetch_subpage_book(
        "浮生六记",
        "浮生六记",
        "沈复（约 1825 年逝世）",
        [
            ("第一卷 闺房记乐", "浮生六記/卷一 閨房記樂"),
            ("第二卷 闲情记趣", "浮生六記/卷二 閑情記趣"),
            ("第三卷 坎坷记愁", "浮生六記/卷三 坎坷記愁"),
            ("第四卷 浪游记快", "浮生六記/卷四 浪遊記快"),
        ],
        "中文维基文库（仅收录前四卷原稿）",
    )

    # 3. 彷徨 & 野草
    fetch_subpage_book(
        "彷徨",
        "彷徨",
        "鲁迅（1936 年逝世）",
        [
            ("# 祝福", "祝福"),
            ("# 在酒楼上", "在酒樓上"),
            ("# 幸福的家庭", "幸福的家庭"),
            ("# 肥皂", "肥皂"),
            ("# 长明灯", "長明燈"),
            ("# 示众", "示衆"),
            ("# 高老夫子", "高老夫子"),
            ("# 孤独者", "孤獨者"),
            ("# 伤逝", "傷逝 (魯迅)"),
            ("# 弟兄", "弟兄"),
            ("# 离婚", "離婚"),
        ],
        "中文维基文库",
    )

    yecao_pages = [
        ("题辞", "野草"),
        ("秋夜", "秋夜"),
        ("影的告别", "影的告别"),
        ("求乞者", "求乞者"),
        ("我的失恋", "我的失戀"),
        ("复仇", "復讎"),
        ("复仇（其二）", "復讎（其二）"),
        ("希望", "希望"),
        ("雪", "雪"),
        ("风筝", "風箏"),
        ("好的故事", "好的故事"),
        ("过客", "過客"),
        ("死火", "死火"),
        ("狗的驳诘", "狗的駁詰"),
        ("失掉的好地狱", "失掉的好地獄"),
        ("墓碣文", "墓碣文"),
        ("颓败线的颤动", "頹敗線的顫動"),
        ("立论", "立論"),
        ("死后", "死後"),
        ("这样的战士", "這樣的戰士"),
        ("聪明人和傻子和奴才", "聰明人和傻子和奴才"),
        ("腊叶", "臘葉"),
        ("淡淡的血痕中", "淡淡的血痕中"),
        ("一觉", "一覺"),
    ]
    fetch_subpage_book(
        "野草",
        "野草",
        "鲁迅（1936 年逝世）",
        [(f"# {t}", p) for t, p in yecao_pages],
        "中文维基文库",
    )

    # 4. 道德经、孙子兵法、人间词话、背影、唐诗三百首、宋词三百首
    fetch_single_page_book("道德经", "道德经", "老子（先秦）", "道德經", chapter_mode="daodejing")
    fetch_single_page_book("孙子兵法", "孙子兵法", "孙武（春秋）", "孫子兵法")
    fetch_single_page_book("人间词话", "人间词话", "王国维（1927 年逝世）", "人間詞話", chapter_mode="cihua")
    fetch_single_page_book("背影", "背影（散文集）", "朱自清（1948 年逝世）", "背影")
    fetch_single_page_book("唐诗三百首", "唐诗三百首", "蘅塘退士编（1778 年逝世）", "唐詩三百首")

    # 5. 论语（20篇）
    lunyu_links = sorted(
        [l for l in fetch_wikisource_links("論語") if l.startswith("論語/") and "全覽" not in l]
    )
    fetch_subpage_book(
        "论语",
        "论语",
        "孔子弟子及再传弟子（先秦）",
        [(f"# {l.split('/', 1)[1]}", l) for l in lunyu_links],
        "中文维基文库",
    )

    # 6. 庄子（33篇）
    zhuangzi_links = [l for l in fetch_wikisource_links("莊子") if l.startswith("莊子/")]
    fetch_subpage_book(
        "庄子",
        "庄子",
        "庄周（战国）",
        [(f"# {l.split('/', 1)[1]}", l) for l in zhuangzi_links],
        "中文维基文库",
    )

    # 7. 世说新语（36篇）
    shishuo_links = [l for l in fetch_wikisource_links("世說新語") if l.startswith("世說新語/")]
    fetch_subpage_book(
        "世说新语",
        "世说新语",
        "刘义庆（444 年逝世）",
        [(f"# {l.split('/', 1)[1]}", l) for l in shishuo_links],
        "中文维基文库",
    )

    # 8. 陶庵梦忆（8卷）
    taoan_links = sorted([l for l in fetch_wikisource_links("陶庵夢憶") if re.match(r"陶庵夢憶/卷\d+", l)])
    fetch_subpage_book(
        "陶庵梦忆",
        "陶庵梦忆",
        "张岱（约 1679 年逝世）",
        [(f"# {l.split('/', 1)[1]}", l) for l in taoan_links],
        "中文维基文库",
    )

    # 9. 儒林外史（55回）
    rulin_links = sorted([l for l in fetch_wikisource_links("儒林外史") if re.match(r"儒林外史/第\d+回", l)])
    fetch_subpage_book(
        "儒林外史",
        "儒林外史",
        "吴敬梓（1754 年逝世）",
        [(l.split("/", 1)[1], l) for l in rulin_links],
        "中文维基文库",
    )

    # 10. 西游记（100回）
    xiyou_links = sorted([l for l in fetch_wikisource_links("西遊記") if re.match(r"西遊記/第\d+回", l)])
    fetch_subpage_book(
        "西游记",
        "西游记",
        "吴承恩（约 1582 年逝世）",
        [(l.split("/", 1)[1], l) for l in xiyou_links],
        "中文维基文库",
    )

    # 11. 三国演义（120回）
    sanguo_links = sorted([l for l in fetch_wikisource_links("三國演義") if re.match(r"三國演義/第\d+回", l)])
    fetch_subpage_book(
        "三国演义",
        "三国演义",
        "罗贯中（约 1400 年逝世）",
        [(l.split("/", 1)[1], l) for l in sanguo_links],
        "中文维基文库",
    )

    # 12. 水浒传（120回）
    shuihu_links = sorted(
        [l for l in fetch_wikisource_links("水滸傳 (120回本)") if re.match(r"水滸傳 \(120回本\)/第\d+回", l)]
    )
    fetch_subpage_book(
        "水浒传",
        "水浒传",
        "施耐庵（约 1370 年逝世）",
        [(l.split("/", 1)[1], l) for l in shuihu_links],
        "中文维基文库",
    )

    # 13. 聊斋志异（精选前2卷，或全部12卷）
    liaozhai_links = sorted([l for l in fetch_wikisource_links("聊齋志異") if re.match(r"聊齋志異/第\d+卷", l)])
    fetch_subpage_book(
        "聊斋志异",
        "聊斋志异",
        "蒲松龄（1715 年逝世）",
        [(f"# {l.split('/', 1)[1]}", l) for l in liaozhai_links],
        "中文维基文库",
    )

    # 14. 史记（名篇列传合集）
    shiji_pages = [
        ("# 项羽本纪", "史記/卷007"),
        ("# 高祖本纪", "史記/卷008"),
        ("# 伯夷列传", "史記/卷061"),
        ("# 管晏列传", "史記/卷062"),
        ("# 孙子吴起列传", "史記/卷065"),
        ("# 商君列传", "史記/卷068"),
        ("# 廉颇蔺相如列传", "史記/卷081"),
        ("# 屈原贾生列传", "史記/卷084"),
        ("# 刺客列传", "史記/卷086"),
        ("# 淮阴侯列传", "史記/卷092"),
        ("# 李将军列传", "史記/卷109"),
        ("# 游侠列传", "史記/卷124"),
        ("# 滑稽列传", "史記/卷126"),
        ("# 太史公自序", "史記/卷130"),
    ]
    fetch_subpage_book(
        "史记（名篇列传合集）",
        "史记（名篇列传合集）",
        "司马迁（西汉）",
        shiji_pages,
        "中文维基文库",
    )


if __name__ == "__main__":
    main()
