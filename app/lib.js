// Pure logic for the baby food scan prototype. No DOM access here, so it
// can be unit tested with `node --test`.

export const METALS = [
  { key: 'lead', label: 'Lead' },
  { key: 'inorganicArsenic', label: 'Inorganic arsenic' },
  { key: 'cadmium', label: 'Cadmium' },
  { key: 'mercury', label: 'Mercury' },
];

// FDA reference levels, in ppb. These are federal enforcement guidance
// levels, NOT health thresholds. Verify against the source before any
// public release.
//   Lead: "Action Levels for Lead in Processed Food Intended for Babies and
//   Young Children" (final guidance, Jan 2025).
//   Inorganic arsenic: "Action Level for Inorganic Arsenic in Rice Cereals
//   for Infants" (final guidance, Aug 2020).
export const FDA_LEVELS = {
  lead: {
    source: 'FDA final guidance, Jan 2025',
    url: 'https://www.federalregister.gov/documents/2025/01/07/2024-31534/action-levels-for-lead-in-processed-food-intended-for-babies-and-young-children-guidance-for',
    byCategory: {
      fruit_vegetable_mixture: 10,
      fruit: 10,
      vegetable: 10,
      yogurt_custard_pudding: 10,
      single_ingredient_meat: 10,
      single_ingredient_root_vegetable: 20,
      dry_infant_cereal: 20,
      dry_infant_cereal_rice: 20,
    },
  },
  inorganicArsenic: {
    source: 'FDA final guidance, Aug 2020',
    url: 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/guidance-industry-action-level-inorganic-arsenic-rice-cereals-infants',
    byCategory: {
      dry_infant_cereal_rice: 100,
    },
  },
};

export function normalizeBarcode(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 14) return null;
  // Store as 12-digit UPC-A when given a 13-digit EAN with a leading 0.
  if (digits.length === 13 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function findProduct(products, rawBarcode) {
  const code = normalizeBarcode(rawBarcode);
  if (!code) return null;
  return products.find((p) => normalizeBarcode(p.barcode) === code) ?? null;
}

export function referenceLevel(metalKey, category) {
  const ref = FDA_LEVELS[metalKey];
  const value = ref?.byCategory?.[category];
  if (value == null) return null;
  return { value, source: ref.source, url: ref.url };
}

// Turn one lab result into display fields. Keeps non-detects distinct from
// missing results, and never computes a percentage without a reference level.
export function describeResult(metalKey, result, category) {
  const ref = referenceLevel(metalKey, category);
  if (!result) {
    return { status: 'missing', text: 'Not reported', ref, pctOfRef: null };
  }
  if (!result.detected) {
    const lod = result.lodPpb != null ? ` (below ${result.lodPpb} ppb)` : '';
    return { status: 'non_detect', text: `Not detected${lod}`, ref, pctOfRef: null };
  }
  const pctOfRef = ref ? Math.round((result.valuePpb / ref.value) * 100) : null;
  return { status: 'detected', text: `${result.valuePpb} ppb`, ref, pctOfRef };
}

export function latestTest(product) {
  const tests = [...(product?.metalTests ?? [])];
  tests.sort((a, b) => b.testedOn.localeCompare(a.testedOn));
  return tests[0] ?? null;
}

export function daysSince(isoDate, today = new Date()) {
  const ms = today.getTime() - new Date(`${isoDate}T00:00:00Z`).getTime();
  return Math.floor(ms / 86400000);
}
