"""Build the prototype's compact data file from the cleaned babyfood-db SQLite.
Usage: python3 -I build_data.py <babyfood_metals.sqlite> <out.json>"""
import sqlite3, json, sys, re, collections, html
db, out = sys.argv[1], sys.argv[2]
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
METALS = ["lead", "arsenic", "cadmium", "mercury"]
GROUP = {  # raw_category -> (label, FDA lead group)
    "pouch": ("Pouch", "food"), "pouch_blend": ("Pouch", "food"), "smoothie_pouch": ("Pouch", "food"),
    "puree_jar": ("Jar", "food"), "jar": ("Jar", "food"), "default": ("Baby food", "food"),
    "meal": ("Meal", "food"), "yogurt": ("Yogurt", "food"),
    "cereal": ("Cereal", "cereal"), "cereal_oat": ("Pouch", "food"), "dry_instant": ("Dry mix", None),
    "bar": ("Snack", None), "snack_crunch": ("Snack", None), "snack_wheel": ("Snack", None),
    "baby_snack": ("Snack", None), "trail_mix": ("Snack", None), "nut_butter": ("Snack", None),
    "nut_butter_puff": ("Snack", None), "puffs": ("Puffs & melts", None), "melts": ("Puffs & melts", None),
    "teether": ("Teether", None), "rusk": ("Teether", None), "juice": ("Juice", None), "formula": ("Formula", None),
}
ROOT = re.compile(r"^(organic\s+)?(sweet potato(es)?|carrots?|beets?|parsnips?|yams?)(\s+puree)?$", re.I)
upcs = collections.defaultdict(list)
for b, p, u, conf in c.execute("select brand, product, gtin_upc, confidence from product_upc"):
    u = re.sub(r"\D", "", u or "")
    if u and [u, conf] not in upcs[(b, p)]:
        upcs[(b, p)].append([u, conf])
rows = c.execute("""select brand, product, raw_category, lot, lot_date, metal, ppb, non_detect
                    from results where source='AB899' and trim(coalesce(product,''))<>'' order by id""")
prods = collections.OrderedDict()
def clean(t):
    try:
        t = t.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        pass
    t = html.unescape(re.sub(r"<[^>]+>", "", t)).replace("\ufe0f", "").replace("ï¸", "")
    return re.sub(r"\s+", " ", t).strip()
names = {}
for b, p, cat, lot, ld, m, v, nd in rows:
    if m not in METALS:
        continue
    nm = clean(p)
    mm = re.match(r"^([A-Z]*\d{3,}(?:-\d)?)[- ]+(.+)$", nm)
    if mm:  # some brands put the batch code in front of the product name
        nm = mm.group(2).strip()
        lot = lot or mm.group(1)
    k = (b, re.sub(r"\b(and|pack)\b|[^a-z0-9]+", " ", nm.lower()).split().__str__())
    names.setdefault(k, (nm, p))
    pr = prods.setdefault(k, {"cat": cat, "lots": collections.OrderedDict(), "raw": set()})
    pr["raw"].add(p)
    key = (lot or "", ld or "")
    samples = pr["lots"].setdefault(key, [])
    # same lot + metal seen again -> next sample of that lot (keeps metals of one sample together)
    for s in samples:
        if m not in s:
            break
    else:
        s = {}; samples.append(s)
    s[m] = "nd" if nd else (round(v, 2) if v is not None else None)
brands = sorted({b for b, _ in prods}, key=str.lower)
outp = []
for (b, _k), pr in prods.items():
    p = names[(b, _k)][0]
    u = []
    for raw in pr["raw"]:
        for x in upcs.get((b, raw), []):
            if x not in u: u.append(x)
    label, fda = GROUP.get(pr["cat"], ("Baby food", "food"))
    lead = {"food": 10, "cereal": 20, None: None}[fda]
    name = p
    if pr["cat"] == "cereal" or re.search(r"\bcereals?\b", name, re.I):
        label, lead = "Cereal", 20
    elif fda == "food" and ROOT.match(name):
        lead = 20
    lots = []
    for (lot, ld), samples in pr["lots"].items():
        for s in samples:
            lots.append([lot, ld] + [s.get(m) for m in METALS])
    lots.sort(key=lambda r: (r[1] or "", r[0]), reverse=True)
    outp.append({"b": brands.index(b), "n": name, "c": label, "pb": lead,
                 "u": u, "l": lots})
json.dump({"brands": brands, "metals": METALS, "products": outp}, open(out, "w"), separators=(",", ":"))
n = sum(len(x["l"]) for x in outp)
print(len(outp), "products", n, "results", sum(1 for x in outp if x["u"]), "with barcode",
      sum(1 for x in outp if x["pb"] == 20), "lead=20")
