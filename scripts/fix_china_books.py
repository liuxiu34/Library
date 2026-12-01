#!/usr/bin/env python3
"""Fix Chinese books that had wrong Gutenberg IDs or needed better chapter formatting."""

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


def fix_hongloumeng() -> None:
    links = sorted([l for l in fetch_wikisource_links("紅樓夢") if re.match(r"紅樓夢/第\d+回", l)])
    parts = ["# 红楼梦\n\n作者：曹雪芹（约 1764 年逝世）\n来源：中文维基文库（公有领域 / Public Domain）"]
    for l in links:
        heading = l.split("/", 1)[1]
        content = fetch_wikisource_page(l, lang="zh", variant="zh-cn")
        if content:
            parts.append(f"{heading}\n\n{content}")
    full = "\n\n".join(parts)
    write_utf8(CHINA_DIR / "红楼梦.txt", full)
    print(f"[FIXED] 红楼梦.txt ({len(full):,} chars, {count_chapters(full)} chapters)")


def fix_nahan() -> None:
    pages = [
        ("自序", "吶喊/自序"),
        ("狂人日记", "狂人日記"),
        ("孔乙己", "孔乙己"),
        ("药", "藥"),
        ("明天", "明天"),
        ("一件小事", "一件小事"),
        ("头发的故事", "頭髮的故事"),
        ("风波", "風波"),
        ("故乡", "故鄉"),
        ("阿Q正传", "阿Q正傳"),
        ("端午节", "端午節"),
        ("白光", "白光"),
        ("兔和猫", "兔和貓"),
        ("鸭的喜剧", "鴨的喜劇"),
        ("社戏", "社戲"),
    ]
    parts = ["# 呐喊\n\n作者：鲁迅（1936 年逝世）\n来源：中文维基文库（公有领域 / Public Domain）"]
    for title, ws_page in pages:
        try:
            content = fetch_wikisource_page(ws_page, lang="zh", variant="zh-cn")
            if content:
                parts.append(f"# {title}\n\n{content}")
        except Exception as e:
            print(f"  [WARN] {ws_page}: {e}")
    full = "\n\n".join(parts)
    write_utf8(CHINA_DIR / "呐喊.txt", full)
    print(f"[FIXED] 呐喊.txt ({len(full):,} chars, {count_chapters(full)} chapters)")


def fix_zhaohuaxishi() -> None:
    raw = fetch_gutenberg_txt(25271)
    text = clean_gutenberg_text(raw, unwrap_lines=False)
    known = {
        "小引", "狗·貓·鼠", "阿長與《山海經》", "《二十四孝圖》", "五猖會",
        "無常", "從百草園到三味書屋", "父親的病", "瑣記", "藤野先生", "范愛農", "後記",
    }
    lines = [ln.strip() for ln in text.split("\n")]
    out_lines: list[str] = []
    para_buf: list[str] = []

    def flush_para() -> None:
        if para_buf:
            out_lines.append("".join(para_buf))
            para_buf.clear()

    for ln in lines:
        if not ln:
            flush_para()
            if out_lines and out_lines[-1] != "":
                out_lines.append("")
        elif ln in known:
            flush_para()
            out_lines.append(f"# {ln}")
        else:
            para_buf.append(ln)
    flush_para()
    body = "\n".join(out_lines).strip()
    full = "# 朝花夕拾\n\n作者：鲁迅（1936 年逝世）\n来源：Project Gutenberg #25271（公有领域 / Public Domain）\n\n" + body
    write_utf8(CHINA_DIR / "朝花夕拾.txt", full)
    print(f"[FIXED] 朝花夕拾.txt ({len(full):,} chars, {count_chapters(full)} chapters)")


def fix_daodejing() -> None:
    content = fetch_wikisource_page("道德經 (王弼本)", lang="zh", variant="zh-cn")
    # Remove Wang Bi's ancient commentary inside 〈...〉 and clean up
    content = re.sub(r"〈[^〉]*〉", "", content)
    content = re.sub(r"(?m)^## ([一二三四五六七八九十百]+章)$", r"## 第\1", content)
    content = re.sub(r"\n{3,}", "\n\n", content).strip()
    full = "# 道德经\n\n作者：老子（先秦）\n来源：中文维基文库《道德经（王弼本）》纯白文（公有领域 / Public Domain）\n\n" + content
    write_utf8(CHINA_DIR / "道德经.txt", full)
    print(f"[FIXED] 道德经.txt ({len(full):,} chars, {count_chapters(full)} chapters)")


if __name__ == "__main__":
    fix_zhaohuaxishi()
    fix_daodejing()
    fix_nahan()
    fix_hongloumeng()
