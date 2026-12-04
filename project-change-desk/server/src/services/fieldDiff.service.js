// DETERMINISTIC comparison: plain code, no AI.
//
// Project briefs are written as "Label: value" facts, e.g.
//   "Project: Cedar Heights (fictional). Entrance facade: limestone. Clubhouse area: 1,200 sqm."
// (one per sentence) or one per line (as text extracted from a PDF usually is).
// We pull those facts out of both versions and compare them field by field.
// Every value and evidence string returned here is copied from the stored
// text, so these changes can't be "hallucinated".

// A label starts a line, or follows ". " or "; ". It begins with a capital
// letter, is at most ~60 characters, and ends with ": ".
const LABEL_PATTERN = /(?<=^|[\r\n]|[.;][ \t]+)([A-Z][A-Za-z0-9 &/()'’,-]{0,60}?):[ \t]+/gm;

// Used to compare labels and values: case, spacing and Unicode variants don't count as changes.
export function normalise(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const stripTrailingPunctuation = (s) => s.replace(/[\s.;]+$/u, '');

/**
 * Finds "Label: value" facts.
 * @returns {{ fields: Map<string, {label, value, evidence}>, duplicates: string[] }}
 *   key = normalised label; evidence = exact text from the document, e.g. "Entrance facade: limestone"
 */
export function extractFields(text) {
  const matches = [...String(text ?? '').matchAll(LABEL_PATTERN)];
  const fields = new Map();
  const duplicates = new Set();

  matches.forEach((match, i) => {
    const label = match[1].trim();
    const valueStart = match.index + match[0].length;
    const valueEnd = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const value = stripTrailingPunctuation(text.slice(valueStart, valueEnd)).trim();
    if (!value) return;

    const evidence = text.slice(match.index, valueStart) + value;
    const key = normalise(label);
    if (fields.has(key)) {
      duplicates.add(label); // the same label twice: we can't know which value is meant
      return;
    }
    fields.set(key, { label, value, evidence: evidence.trim() });
  });

  // Ambiguous labels are left out of the deterministic comparison (the AI may still discuss them).
  for (const label of duplicates) fields.delete(normalise(label));
  return { fields, duplicates: [...duplicates] };
}

/**
 * Compares the facts of two versions.
 * @returns {{
 *   changes: Array<{ id, field, changeType, oldValue, newValue, oldEvidence, newEvidence }>,
 *   unchangedFields: string[],
 *   ambiguousFields: string[],
 * }}
 */
export function diffFields(oldText, newText) {
  const oldResult = extractFields(oldText);
  const newResult = extractFields(newText);
  const changes = [];
  const unchangedFields = [];

  // Walk the labels in document order: new version first, then any removed ones.
  const keys = [...new Set([...newResult.fields.keys(), ...oldResult.fields.keys()])];
  for (const key of keys) {
    const before = oldResult.fields.get(key);
    const after = newResult.fields.get(key);

    if (before && after) {
      if (normalise(before.value) === normalise(after.value)) {
        unchangedFields.push(after.label);
        continue;
      }
      changes.push({
        field: after.label,
        changeType: 'modified',
        oldValue: before.value,
        newValue: after.value,
        oldEvidence: before.evidence,
        newEvidence: after.evidence,
      });
    } else if (after) {
      changes.push({
        field: after.label,
        changeType: 'added',
        oldValue: null,
        newValue: after.value,
        oldEvidence: null,
        newEvidence: after.evidence,
      });
    } else {
      changes.push({
        field: before.label,
        changeType: 'removed',
        oldValue: before.value,
        newValue: null,
        oldEvidence: before.evidence,
        newEvidence: null,
      });
    }
  }

  // Short ids ("C1", "C2"...) let the AI refer to each change unambiguously.
  changes.forEach((change, i) => {
    change.id = `C${i + 1}`;
  });

  return {
    changes,
    unchangedFields,
    ambiguousFields: [...new Set([...oldResult.duplicates, ...newResult.duplicates])],
  };
}
