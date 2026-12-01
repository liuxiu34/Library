#!/usr/bin/env python3
"""Fetch and clean public-domain foreign original texts into books/<country>/原文/."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect_public_domain_books import (
    BOOKS_DIR,
    clean_gutenberg_text,
    fetch_aozora_zip,
    fetch_gutenberg_txt,
    write_utf8,
)

# (country_folder, filename_stem, source_type, source_id_or_url, unwrap_lines)
FOREIGN_CATALOG: list[tuple[str, str, str, int | str, bool]] = [
    # 英国 (UK)
    ("英国", "Pride_and_Prejudice", "gutenberg", 1342, True),
    ("英国", "The_Adventures_of_Sherlock_Holmes", "gutenberg", 1661, True),
    ("英国", "Great_Expectations", "gutenberg", 1400, True),
    ("英国", "A_Tale_of_Two_Cities", "gutenberg", 98, True),
    ("英国", "Jane_Eyre", "gutenberg", 1260, True),
    ("英国", "Wuthering_Heights", "gutenberg", 768, True),
    ("英国", "Alices_Adventures_in_Wonderland", "gutenberg", 11, True),
    ("英国", "Robinson_Crusoe", "gutenberg", 521, True),
    ("英国", "The_Picture_of_Dorian_Gray", "gutenberg", 174, True),
    ("英国", "Frankenstein", "gutenberg", 84, True),
    ("英国", "The_Time_Machine", "gutenberg", 35, True),
    ("英国", "The_War_of_the_Worlds", "gutenberg", 36, True),
    ("英国", "Hamlet", "gutenberg", 1524, False),
    ("英国", "Macbeth", "gutenberg", 1533, False),
    ("英国", "Bacon_Essays", "gutenberg", 575, True),
    ("英国", "On_the_Origin_of_Species", "gutenberg", 1228, True),
    ("英国", "The_Wealth_of_Nations", "gutenberg", 3300, True),

    # 美国 (USA)
    ("美国", "The_Great_Gatsby", "gutenberg", 64317, True),
    ("美国", "The_Adventures_of_Tom_Sawyer", "gutenberg", 74, True),
    ("美国", "Adventures_of_Huckleberry_Finn", "gutenberg", 76, True),
    ("美国", "The_Call_of_the_Wild", "gutenberg", 215, True),
    ("美国", "O_Henry_The_Four_Million", "gutenberg", 2776, True),
    ("美国", "Moby_Dick", "gutenberg", 2701, True),
    ("美国", "Poe_Tales_of_Mystery_and_Imagination", "gutenberg", 2147, True),
    ("美国", "Little_Women", "gutenberg", 514, True),
    ("美国", "The_Scarlet_Letter", "gutenberg", 25344, True),
    ("美国", "Walden", "gutenberg", 205, True),
    ("美国", "Emerson_Essays", "gutenberg", 16643, True),
    ("美国", "Autobiography_of_Benjamin_Franklin", "gutenberg", 20203, True),
    ("美国", "Leaves_of_Grass", "gutenberg", 1322, False),

    # 法国 (France) - 原著或百年公版英译
    ("法国", "Les_Miserables", "gutenberg", 135, True),
    ("法国", "The_Count_of_Monte_Cristo", "gutenberg", 1184, True),
    ("法国", "The_Three_Musketeers", "gutenberg", 1257, True),
    ("法国", "Twenty_Thousand_Leagues_Under_the_Sea", "gutenberg", 164, True),
    ("法国", "Maupassant_Original_Short_Stories", "gutenberg", 3090, True),
    ("法国", "The_Red_and_the_Black", "gutenberg", 44747, True),
    ("法国", "Madame_Bovary", "gutenberg", 2413, True),
    ("法国", "Montaigne_Essays", "gutenberg", 3600, True),
    ("法国", "The_Social_Contract", "gutenberg", 46333, True),
    ("法国", "Candide", "gutenberg", 19942, True),

    # 俄国 (Russia) - 公版老英译 (Garnett / Maude 等百年公版)
    ("俄国", "War_and_Peace", "gutenberg", 2600, True),
    ("俄国", "Anna_Karenina", "gutenberg", 1399, True),
    ("俄国", "Crime_and_Punishment", "gutenberg", 2554, True),
    ("俄国", "The_Brothers_Karamazov", "gutenberg", 28054, True),
    ("俄国", "Chekhov_The_Lady_with_the_Dog_and_Other_Stories", "gutenberg", 13415, True),
    ("俄国", "Fathers_and_Sons", "gutenberg", 30723, True),
    ("俄国", "Dead_Souls", "gutenberg", 1081, True),
    ("俄国", "The_Captains_Daughter", "gutenberg", 40964, True),

    # 德语区 (Germany / Austria)
    ("德语区", "The_Metamorphosis", "gutenberg", 5200, True),
    ("德语区", "Die_Verwandlung_DE", "gutenberg", 22367, True),
    ("德语区", "The_Sorrows_of_Young_Werther", "gutenberg", 2527, True),
    ("德语区", "Faust_Part_1", "gutenberg", 14591, False),
    ("德语区", "Grimms_Fairy_Tales", "gutenberg", 2591, True),
    ("德语区", "Thus_Spoke_Zarathustra", "gutenberg", 1998, True),
    ("德语区", "The_Wisdom_of_Life", "gutenberg", 10741, True),

    # 日本 (Japan) - 青空文库纯日文原著
    ("日本", "羅生門_芥川龍之介", "aozora", "https://www.aozora.gr.jp/cards/000879/files/127_ruby_150.zip", False),
    ("日本", "藪の中_芥川龍之介", "aozora", "https://www.aozora.gr.jp/cards/000879/files/179_ruby_185.zip", False),
    ("日本", "吾輩は猫である_夏目漱石", "aozora", "https://www.aozora.gr.jp/cards/000148/files/789_ruby_5639.zip", False),
    ("日本", "こころ_夏目漱石", "aozora", "https://www.aozora.gr.jp/cards/000148/files/773_ruby_5968.zip", False),
    ("日本", "坊っちゃん_夏目漱石", "aozora", "https://www.aozora.gr.jp/cards/000148/files/752_ruby_2438.zip", False),

    # 其他国家与古希腊罗马 (Italy / Spain / Denmark / India / Ancient Greece & Rome)
    ("其他国家与古希腊罗马", "Don_Quixote_Cervantes", "gutenberg", 996, True),
    ("其他国家与古希腊罗马", "The_Divine_Comedy_Dante", "gutenberg", 8800, False),
    ("其他国家与古希腊罗马", "Andersens_Fairy_Tales", "gutenberg", 1597, True),
    ("其他国家与古希腊罗马", "Gitanjali_Tagore", "gutenberg", 7164, False),
    ("其他国家与古希腊罗马", "Stray_Birds_Tagore", "gutenberg", 6524, False),
    ("其他国家与古希腊罗马", "The_Prince_Machiavelli", "gutenberg", 1232, True),
    ("其他国家与古希腊罗马", "The_Adventures_of_Pinocchio", "gutenberg", 500, True),
    ("其他国家与古希腊罗马", "Meditations_Marcus_Aurelius_George_Long_1862", "gutenberg", 2680, True),
    ("其他国家与古希腊罗马", "The_Republic_Plato_Jowett_1871", "gutenberg", 1497, True),
    ("其他国家与古希腊罗马", "The_Iliad_Homer_Butler", "gutenberg", 2199, True),
    ("其他国家与古希腊罗马", "The_Odyssey_Homer_Butler", "gutenberg", 1727, True),
    ("其他国家与古希腊罗马", "Aesops_Fables", "gutenberg", 21, True),
]


def _fetch_one(item: tuple[str, str, str, int | str, bool]) -> tuple[bool, str]:
    country, stem, src_type, src_ref, unwrap = item
    out_dir = BOOKS_DIR / country / "原文"
    out_path = out_dir / f"{stem}.txt"
    if out_path.exists():
        return True, f"[SKIP] {country}/原文/{stem}.txt"
    try:
        if src_type == "gutenberg":
            raw = fetch_gutenberg_txt(int(src_ref))
            cleaned = clean_gutenberg_text(raw, unwrap_lines=unwrap)
        elif src_type == "aozora":
            cleaned = fetch_aozora_zip(str(src_ref))
        else:
            raise ValueError(src_type)
        write_utf8(out_path, cleaned)
        return True, f"[OK] {country}/原文/{stem}.txt ({len(cleaned):,} chars)"
    except Exception as err:
        return False, f"[FAIL] {country}/原文/{stem}.txt ({src_ref}): {err}"


def main() -> None:
    ok = 0
    fail = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(_fetch_one, item) for item in FOREIGN_CATALOG]
        for fut in as_completed(futures):
            success, msg = fut.result()
            print(msg, flush=True)
            if success:
                ok += 1
            else:
                fail += 1
    print(f"Done: {ok} succeeded, {fail} failed.", flush=True)


if __name__ == "__main__":
    main()
