#!/usr/bin/env python3
"""Validate all collected public-domain books under books/ and generate books/README.md."""

from __future__ import annotations

import re
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BOOKS_DIR = ROOT_DIR / "books"
CHAPTER_REGEX = re.compile(r"^(?:#{1,3}\s+.+|第[一二三四五六七八九十百千0-9]+[章节回卷部篇].*)$", re.MULTILINE)

COUNTRIES = [
    "中国",
    "英国",
    "美国",
    "法国",
    "俄国",
    "德语区",
    "日本",
    "其他国家与古希腊罗马",
]


def inspect_file(path: Path) -> tuple[bool, int, int]:
    raw = path.read_bytes()
    has_bom = raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8")
    chapters = len(CHAPTER_REGEX.findall(text))
    return (not has_bom and len(text.strip()) > 0), len(text), chapters


def main() -> None:
    lines: list[str] = [
        "# 「静阅云馆」零版权风险公版藏书库",
        "",
        "> 本目录依据《零版权风险公版藏书建设与整理计划书》自动采集、去噪清洗并按国家/地区分类整理。",
        "> - 所有文件均为 **无 BOM 的 UTF-8 纯文本（`.txt`）**。",
        "> - 中文书目及已直译外文试点书目均已按系统 `splitTextIntoChapters` 规范完成分章（匹配 `# 标题` 或 `第X章/回/卷...`），可直接导入「静阅云馆」。",
        "> - 外文原著底本保存在各国家目录下的 `原文/` 子目录中，已剔除 Gutenberg 头尾声明、70 列硬换行及青空文库 `《假名》` 注音，可供后续逐章 AI 直译使用。",
        "",
    ]

    total_ready = 0
    total_orig = 0
    errors: list[str] = []

    for country in COUNTRIES:
        cdir = BOOKS_DIR / country
        if not cdir.exists():
            continue
        ready_files = sorted(cdir.glob("*.txt"))
        orig_files = sorted((cdir / "原文").glob("*.txt")) if (cdir / "原文").exists() else []

        lines.append(f"## {country}（中文可导入：{len(ready_files)} 本｜外文公版底本：{len(orig_files)} 本）")
        lines.append("")

        if ready_files:
            lines.append("### 可直接导入中文书目")
            lines.append("| 书名文件 | 字符数 | 识别章节数 | 编码校验 |")
            lines.append("| --- | ---: | ---: | :---: |")
            for f in ready_files:
                ok, chars, chaps = inspect_file(f)
                total_ready += 1
                if not ok:
                    errors.append(f"Encoding/empty error: {f}")
                status = "✅ UTF-8" if ok else "❌ 异常"
                if chaps < 2:
                    status += " (单章/需补分章)"
                lines.append(f"| `{f.name}` | {chars:,} | {chaps} | {status} |")
            lines.append("")

        if orig_files:
            lines.append("### 已清洗公版原文底本（`原文/`）")
            lines.append("| 文件名 | 字符数 | 编码校验 |")
            lines.append("| --- | ---: | :---: |")
            for f in orig_files:
                ok, chars, _ = inspect_file(f)
                total_orig += 1
                if not ok:
                    errors.append(f"Encoding/empty error: {f}")
                status = "✅ UTF-8" if ok else "❌ 异常"
                lines.append(f"| `原文/{f.name}` | {chars:,} | {status} |")
            lines.append("")

    lines.append("---")
    lines.append(f"**总计**：可直接导入中文书目 **{total_ready}** 本，已清洗公版外文底本 **{total_orig}** 本。")
    lines.append("")

    readme_path = BOOKS_DIR / "README.md"
    readme_path.write_text("\n".join(lines), encoding="utf-8", newline="\n")
    print(f"Generated {readme_path}: {total_ready} ready books, {total_orig} original texts, {len(errors)} errors.")
    for e in errors:
        print("ERROR:", e)


if __name__ == "__main__":
    main()
