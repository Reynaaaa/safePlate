"""Summarize USDA PDP 2022 baby food pesticide results.
Usage: python3 -I pdp_babyfood.py <unzipped PDP 2022 dir> <out.json>"""
import sys, json, os, statistics as st
import pandas as pd
d, out = sys.argv[1], sys.argv[2]
FOODS = {"IG": "Green beans", "IH": "Peaches", "IP": "Pears", "IS": "Sweet potatoes"}
S_COLS = "SAMPLE_PK STATE YEAR MONTH DAY SITE COMMOD SOURCE_ID VARIETY ORIGIN COUNTRY DISTTYPE COMMTYPE CLAIM QUANTITY GROWST PACKST DISTST".split()
R_COLS = "SAMPLE_PK COMMOD COMMTYPE LAB PESTCODE TESTCLASS CONCEN LOD CONUNIT CONFMETHOD CONFMETHOD2 ANNOTATE QUANTITATE MEAN EXTRACT DETERMIN".split()
S = pd.read_csv(os.path.join(d, "PDP22Samples.txt"), sep="|", header=None, names=S_COLS, dtype=str, keep_default_na=False)
S = S[S.COMMOD.isin(FOODS)]
R = pd.read_csv(os.path.join(d, "PDP22Results.txt"), sep="|", header=None, names=R_COLS, dtype=str, keep_default_na=False)
R = R[R.COMMOD.isin(FOODS)]
x = pd.ExcelFile(os.path.join(d, "PDP ReferenceTables 2022.xls"))
def sheet(n):
    t = x.parse(n, header=None); i = t.index[t.iloc[:, 0].astype(str).str.strip().str.endswith("Code")][0]
    t.columns = t.iloc[i]; return t.iloc[i + 1:].dropna(how="all")
names = {str(r["Pest Code"]).zfill(3): str(r["Pesticide Name"]).strip() for _, r in sheet("Pest Code").iterrows()}
tol = {}
for _, r in sheet("Tolerance").iterrows():
    tol[(str(r["Pesticide Code"]).zfill(3), r["Commodity Code"])] = (str(r["EPA Tolerance Value"]).strip(), str(r["pp_"]).strip(), str(r["Note"]).strip())
def to_ppb(v, u):
    v = float(v); return v * 1000 if u == "M" else v / 1000 if u == "T" else v
res = {}
for code, food in FOODS.items():
    s = S[S.COMMOD == code]; r = R[R.COMMOD == code].copy()
    r["det"] = r.CONCEN.str.strip() != ""
    det = r[r.det]
    per = det.groupby("SAMPLE_PK").size()
    n = len(s)
    pests = []
    for pc, g in det.groupby("PESTCODE"):
        vals = [to_ppb(c, u) for c, u in zip(g.CONCEN, g.CONUNIT)]
        t = tol.get((pc.zfill(3), code))
        tppb = None; tnote = None
        if t:
            try: tppb = to_ppb(t[0], t[1] if t[1] in "MBT" else "M")
            except ValueError: tnote = {"NT": "no tolerance", "EX": "exempt"}.get(t[0], t[0])
            if t[2] == "AL": tnote = "FDA action level"
        pests.append({"name": names.get(pc.zfill(3), pc), "samples": int(g.SAMPLE_PK.nunique()),
                      "pct": round(100 * g.SAMPLE_PK.nunique() / n, 1), "median": round(st.median(vals), 3),
                      "max": round(max(vals), 3), "limit": tppb, "limitNote": tnote,
                      "maxPctLimit": round(100 * max(vals) / tppb, 1) if tppb else None})
    pests.sort(key=lambda p: -p["samples"])
    over = r[r.ANNOTATE.str.contains("X")]
    notol = r[r.ANNOTATE.str.contains("V")]
    org = s[s.CLAIM == "PO"]
    org_det = det[det.SAMPLE_PK.isin(org.SAMPLE_PK)].SAMPLE_PK.nunique()
    res[food] = {"samples": n, "withResidue": int(per.size), "pctWithResidue": round(100 * per.size / n, 1),
                 "medianResiduesIfAny": float(st.median(per)) if len(per) else 0, "maxResidues": int(per.max()) if len(per) else 0,
                 "pesticidesTested": int(r.PESTCODE.nunique()), "overLimit": int(over.SAMPLE_PK.nunique()), "noToleranceDetects": int(notol.SAMPLE_PK.nunique()),
                 "noTolerancePesticides": sorted({names.get(c.zfill(3), c) for c in notol.PESTCODE}),
                 "organicSamples": int(len(org)), "organicWithResidue": int(org_det), "pesticides": pests}
json.dump({"source": "USDA Pesticide Data Program, 2022 (released Dec 2023)", "url": "https://www.ams.usda.gov/datasets/pdp/pdpdata",
           "foods": res}, open(out, "w"), indent=1)
for f, v in res.items():
    print(f, {k: v[k] for k in v if k != "pesticides"}); print("   ", [(p["name"], p["pct"], p["median"], p["max"], p["limit"], p["maxPctLimit"]) for p in v["pesticides"][:6]])
