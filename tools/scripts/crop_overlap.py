#!/usr/bin/env python3
"""从 jar 的 en_us.json 提取物品/方块名，找出跨模组重名的食材/作物（按英文名归一化比较）。
用法: python3 -I crop_overlap.py <jars根目录> slug [...]"""
import zipfile, json, os, sys, re, glob
root = sys.argv[1]
items = {}  # norm -> [(slug, key, name)]
KEYW = re.compile(r"(seed|crop|sapling|tomato|onion|cabbage|lettuce|rice|corn|maize|grape|cheese|wine|beer|tea|coffee|strawberr|barley|oat|eggplant|cucumber|avocado|pepper|chili|potato|carrot|garlic|herb|hops|hop|flax|cherry|apple|banana|lemon|lime|orange|mango|peach|pear|plum|olive|bean|soy|pea|pumpkin|melon|berr|cotton|sugar|salt|butter|milk|flour|dough|bread|pasta|noodle|knife|cooking pot|pot|stove|skillet|keg|barrel|cutting board|crate|basket|sack|bag of)", re.I)
def norm(n):
    n = n.lower()
    n = re.sub(r"[^a-z ]", "", n)
    n = re.sub(r"\b(wild|block of|crate of|bag of|sack of|seeds?|crop|slice|sliced)\b", "", n)
    return re.sub(r"\s+", " ", n).strip()
for slug in sys.argv[2:]:
    for jar in glob.glob(os.path.join(root, slug, "*.jar")):
        with zipfile.ZipFile(jar) as zf:
            for nm in zf.namelist():
                if re.match(r"assets/[^/]+/lang/en_us\.json$", nm):
                    try:
                        lang = json.loads(zf.read(nm).decode("utf-8", "replace"))
                    except Exception:
                        continue
                    for k, v in lang.items():
                        if not isinstance(v, str): continue
                        if not (k.startswith("item.") or k.startswith("block.")): continue
                        if k.count(".") != 2: continue
                        if KEYW.search(v):
                            items.setdefault(norm(v), []).append((slug, k, v))
dups = {n: l for n, l in items.items() if len({x[0] for x in l}) > 1 and n}
for n in sorted(dups):
    print(f"{n}: " + " | ".join(f"{s}:{v}" for s, k, v in dups[n]))
