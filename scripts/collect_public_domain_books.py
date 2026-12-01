#!/usr/bin/env python3
"""Public-domain book collector & cleaner for 静阅云馆 (Library).

Fetches public-domain texts from:
- Project Gutenberg mirror (aleph.pglaf.org)
- Chinese/Foreign Wikisource (MediaWiki API)
- Aozora Bunko (aozora.gr.jp ZIP/Shift_JIS)
- Standard Ebooks (EPUB)

Outputs clean, BOM-free UTF-8 .txt files organized by country under `books/`.
"""

from __future__ import annotations

import html
import io
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Iterable

ROOT_DIR = Path(__file__).resolve().parent.parent
BOOKS_DIR = ROOT_DIR / "books"

USER_AGENT = "LibraryPublicDomainCollector/1.0 (https://github.com/public-domain-archival; archival@example.org)"
CHAPTER_REGEX = re.compile(r"^(?:#{1,3}\s+.+|第[一二三四五六七八九十百千0-9]+[章节回卷部篇].*)$", re.MULTILINE)


def http_get(url: str, timeout: int = 30, retries: int = 5, polite_delay: float = 0.0) -> bytes:
    if polite_delay > 0:
        time.sleep(polite_delay)
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as err:
            last_err = err
            if err.code in (429, 503) and attempt < retries - 1:
                retry_after = err.headers.get("Retry-After")
                wait_s = float(retry_after) if (retry_after and retry_after.isdigit()) else 2.5 * (attempt + 1)
                time.sleep(min(wait_s, 15.0))
                continue
            if attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
        except Exception as err:
            last_err = err
            if attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_gutenberg_txt(ebook_id: int) -> str:
    """Fetch plain text from Project Gutenberg official mirror (aleph.pglaf.org)."""
    urls = [
        f"https://aleph.pglaf.org/cache/epub/{ebook_id}/pg{ebook_id}.txt",
        f"https://aleph.pglaf.org/cache/epub/{ebook_id}/pg{ebook_id}.txt.utf8",
    ]
    raw_bytes: bytes | None = None
    for url in urls:
        try:
            raw_bytes = http_get(url)
            break
        except Exception:
            continue
    if raw_bytes is None:
        raise RuntimeError(f"Could not download Gutenberg #{ebook_id}")
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace")


def clean_gutenberg_text(raw: str, unwrap_lines: bool = True) -> str:
    """Strip Gutenberg header/footer and optionally unwrap 70-column hard line breaks."""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")

    start_m = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", text, re.IGNORECASE)
    if start_m:
        text = text[start_m.end():]
    end_m = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", text, re.IGNORECASE)
    if end_m:
        text = text[:end_m.start()]

    text = text.strip()

    if unwrap_lines:
        paragraphs = re.split(r"\n{2,}", text)
        cleaned_paras: list[str] = []
        for p in paragraphs:
            lines = [ln.strip() for ln in p.split("\n") if ln.strip()]
            if not lines:
                continue
            # Keep short standalone headings or verse-like blocks intact if every line is short & capitalized
            if len(lines) == 1:
                cleaned_paras.append(lines[0])
            else:
                cleaned_paras.append(" ".join(lines))
        text = "\n\n".join(cleaned_paras)

    return text.strip() + "\n"


def clean_aozora_text(raw_bytes: bytes) -> str:
    """Decode Shift_JIS/CP932 Aozora Bunko text and strip ruby/editorial markers."""
    text = raw_bytes.decode("cp932", errors="replace").replace("\r\n", "\n").replace("\r", "\n")

    # Remove the 【テキスト中に現れる記号について】 header block
    text = re.sub(
        r"-{10,}\n【テキスト中に現れる記号について】.*?\n-{10,}\n*",
        "",
        text,
        flags=re.DOTALL,
    )

    # Remove footer starting with 底本：
    footer_m = re.search(r"\n底本：", text)
    if footer_m:
        text = text[:footer_m.start()]

    # Remove Aozora ruby and editorial notes
    text = text.replace("｜", "")
    text = re.sub(r"《[^》]*》", "", text)
    text = re.sub(r"［＃[^］]*］", "", text)

    # Normalize excessive blank lines
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip() + "\n"


def fetch_aozora_zip(url: str) -> str:
    data = http_get(url)
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        txt_names = [n for n in zf.namelist() if n.lower().endswith(".txt")]
        if not txt_names:
            raise RuntimeError(f"No .txt in {url}")
        return clean_aozora_text(zf.read(txt_names[0]))


class _WikisourceHTMLParser(HTMLParser):
    """Extract clean prose paragraphs and headings from Wikisource parsed HTML."""

    SKIP_TAGS = {"script", "style", "table", "sup", "noscript"}
    BLOCK_TAGS = {"p", "h1", "h2", "h3", "h4", "li", "dd", "dt", "blockquote", "div"}

    def __init__(self) -> None:
        super().__init__()
        self.skip_depth = 0
        self.skip_classes = {
            "ws-noexport",
            "noprint",
            "mw-editsection",
            "reference",
            "printfooter",
            "licenseContainer",
            "headerContainer",
        }
        self.skip_ids = {"headerContainer", "toc", "catlinks"}
        self.in_heading: str | None = None
        self.chunks: list[str] = []
        self.current: list[str] = []

    def _has_skip_attr(self, attrs: list[tuple[str, str | None]]) -> bool:
        for k, v in attrs:
            if not v:
                continue
            if k == "id" and v in self.skip_ids:
                return True
            if k == "class":
                classes = set(v.split())
                if classes & self.skip_classes:
                    return True
        return False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.skip_depth > 0:
            self.skip_depth += 1
            return
        if tag in self.SKIP_TAGS or self._has_skip_attr(attrs):
            self.skip_depth = 1
            return
        if tag == "br":
            self.current.append("\n")
        elif tag in {"h2", "h3", "h4"}:
            self._flush()
            self.in_heading = tag
        elif tag in self.BLOCK_TAGS:
            self._flush()

    def handle_endtag(self, tag: str) -> None:
        if self.skip_depth > 0:
            self.skip_depth -= 1
            return
        if tag in {"h2", "h3", "h4"} and self.in_heading == tag:
            text = "".join(self.current).strip()
            self.current.clear()
            self.in_heading = None
            if text:
                self.chunks.append(f"## {text}")
        elif tag in self.BLOCK_TAGS:
            self._flush()

    def handle_data(self, data: str) -> None:
        if self.skip_depth == 0:
            self.current.append(data)

    def _flush(self) -> None:
        text = "".join(self.current)
        self.current.clear()
        lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.split("\n")]
        cleaned = "\n".join(ln for ln in lines if ln)
        if cleaned:
            self.chunks.append(cleaned)

    def get_text(self) -> str:
        self._flush()
        return "\n\n".join(self.chunks)


def fetch_wikisource_page(
    page_title: str,
    lang: str = "zh",
    variant: str | None = "zh-cn",
) -> str:
    """Fetch a single Wikisource page via MediaWiki parse API and return clean text."""
    params = {
        "action": "parse",
        "page": page_title,
        "prop": "text",
        "format": "json",
        "redirects": "1",
    }
    if variant and lang == "zh":
        params["variant"] = variant
    url = f"https://{lang}.wikisource.org/w/api.php?{urllib.parse.urlencode(params)}"
    data = json.loads(http_get(url, polite_delay=0.25).decode("utf-8"))
    if "error" in data:
        raise RuntimeError(f"Wikisource error for {page_title}: {data['error']}")
    raw_html = data["parse"]["text"]["*"]
    parser = _WikisourceHTMLParser()
    parser.feed(raw_html)
    text = parser.get_text()
    # Remove lingering Wikisource boilerplate lines
    lines = []
    for para in text.split("\n\n"):
        if para.startswith("本作品在全世界都属于公有领域") or para.startswith("本作品在美國") or "Public domain" in para and len(para) < 160:
            continue
        lines.append(para)
    return "\n\n".join(lines).strip()


def fetch_wikisource_links(page_title: str, lang: str = "zh") -> list[str]:
    """List subpage links on a Wikisource index page."""
    params = {
        "action": "parse",
        "page": page_title,
        "prop": "links",
        "format": "json",
        "redirects": "1",
    }
    url = f"https://{lang}.wikisource.org/w/api.php?{urllib.parse.urlencode(params)}"
    data = json.loads(http_get(url, polite_delay=0.25).decode("utf-8"))
    if "error" in data:
        raise RuntimeError(f"Wikisource links error for {page_title}: {data['error']}")
    return [item["*"] for item in data["parse"]["links"] if item.get("ns") == 0]


def write_utf8(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content.strip() + "\n", encoding="utf-8", newline="\n")


def count_chapters(text: str) -> int:
    return len(CHAPTER_REGEX.findall(text))


if __name__ == "__main__":
    print("Collector utilities loaded. Root:", ROOT_DIR)
