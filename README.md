# SafePlate

Family food safety guidance for US households with young children.

## Baby food scan prototype (`app/`)

A small, dependency-free, mobile-first web page: scan or type a baby food
barcode and see that product's latest heavy-metal test results (the per-lot
disclosures California AB 899 requires), plus nutrition and safety notes.

> **All product data is demo data.** Brands are "Demo Brand A–D", barcodes
> start with `0000000000`, and every number is made up. Nothing here is a real
> test result. See `app/data/sample-products.json`.

### Run it

```sh
npm start          # serves app/ at http://localhost:5173 (or: cd app && python3 -m http.server 5173)
npm test           # unit tests for app/lib.js (Node 20+)
```

Try `?barcode=000000000017` in the URL, or pick a demo product on the page.

### What it shows

- **Heavy metals** (lead, inorganic arsenic, cadmium, mercury) for the most
  recent tested lot, with the lot number and test date.
- Non-detects ("below X ppb") are kept distinct from missing results.
- Where FDA has an action level for that metal and food type (lead: Jan 2025
  guidance; inorganic arsenic in infant rice cereal: Aug 2020), it shows the
  level and "% of it" with a neutral grey bar. No red/green, no combined score,
  no brand ranking, per earlier decisions.
- **Nutrition** per serving, an added-sugar note for under-2s, allergens and a
  texture/choking note.

### Camera scanning

Uses the browser's built-in `BarcodeDetector` (Chrome/Edge on Android). iOS
Safari does not support it yet, so the page falls back to typing the number.
Adding a small library such as ZXing would cover iPhone; left out to keep the
prototype dependency-free.

See [docs/prototype-notes.md](docs/prototype-notes.md) for limitations and next steps.

![Prototype screenshot](docs/screenshot-sweet-potato.png)
