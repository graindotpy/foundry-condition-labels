/**
 * Pure helpers for [Grainserver] Condition Labels (no Foundry globals, so they can be unit tested).
 */

/**
 * The text shown next to a status icon.
 * @param {object} entry
 * @param {string} entry.id        The status id.
 * @param {string} [entry.title]   The localized status name (core puts it in the icon's tooltip).
 * @param {number} [entry.level]   A level to show after the name (dnd5e exhaustion).
 * @returns {string}
 */
export function labelFor({ id, title, level }) {
  const name = (title ?? "").trim() || humanize(id);
  return (Number.isFinite(level) && level > 0) ? `${name} ${level}` : name;
}

/** "deafened" -> "Deafened", "half-cover" -> "Half Cover". */
export function humanize(id = "") {
  return String(id).split(/[-_\s]+/).filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/**
 * Order the entries for display. Returns a new array; the input is untouched.
 * @param {Array<{label: string}>} entries
 * @param {boolean} sort   Alphabetical (true) or the original order (false).
 * @param {string} [lang]  Locale for the comparison.
 */
export function orderEntries(entries, sort, lang) {
  const out = [...entries];
  if ( !sort ) return out;
  const collator = new Intl.Collator(lang, { sensitivity: "base", numeric: true });
  return out.sort((a, b) => collator.compare(a.label, b.label));
}

/** Clamp the column setting to 1..4 and work out how many rows the grid needs. */
export function gridShape(count, columns) {
  const cols = Math.min(4, Math.max(1, Math.round(Number(columns) || 2)));
  const used = Math.max(1, Math.min(cols, count));
  return { columns: used, rows: Math.max(1, Math.ceil(count / used)) };
}
