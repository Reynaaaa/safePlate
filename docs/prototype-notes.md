# Baby food scan prototype: notes

Scope (decided 2026-12-06): baby food barcode scan showing AB 899 heavy-metal
results plus nutrition/safety info. Non-goals: scanning any food, "best brand"
picks. Nearby-store lookup comes after beta.

## Before this goes beyond a demo

1. **Employer / IP check.** The project log says to confirm employer invention
   assignment and outside-activity policies before coding, using only personal
   accounts and equipment. This prototype was written in a personal repo with
   no employer code or data, but that check is still the founder's to confirm.
2. **Real data source.** AB 899 results live on each manufacturer's website
   (reached via the package QR code). There is no central database, formats
   differ by brand, and site terms of use need checking before scraping or
   republishing. Options: manual entry for ~10 brands first, then per-brand
   parsers.
3. **Barcode to product mapping.** Needs a source of UPCs for baby foods.
   Open Food Facts is one option but is ODbL-licensed (share-alike on the
   database), so review obligations before mixing it into our data.
4. **Expert review** of all wording (action levels vs. health thresholds,
   added sugar, choking notes) before anyone outside the team sees it.
5. **Reference levels** in `app/lib.js` were checked against FDA pages on
   2026-12-19; recheck before release and add new FDA "Closer to Zero" levels
   as they are finalized.

## Data shape (`app/data/sample-products.json`)

Per product: barcode, brand, name, age band, FDA food category, disclosure URL,
nutrition, allergens, choking note, and `metalTests[]` (lot, testedOn, and per
metal `{ detected, valuePpb, lodPpb }`). Maps onto the log's `lab_observations`
and `regulatory_limits` tables when we move to a database.
