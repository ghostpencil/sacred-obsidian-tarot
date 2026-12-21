// Renders the saved-reading content as HTML for a journal page. Input is the archive projection
// (revealed cards only); every value is escaped before it is placed in markup.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

const DEFAULT_LABELS = Object.freeze({
  untitled: "Sacred Obsidian Reading",
  reversed: "Reversed",
  upright: "Upright",
  none: "No cards were revealed.",
  deck: "Deck",
  saved: "Saved"
});

export const MAX_TITLE_LENGTH = 80;

/** Journal entry name: the public question (shortened if long), or a dated default. */
export function archiveTitle(archive, labels = {}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  if (!archive.question) return `${l.untitled} — ${archive.savedAt.slice(0, 10)}`;
  // The full question is printed in the page body; a long one is shortened for the entry name.
  return archive.question.length <= MAX_TITLE_LENGTH ? archive.question : `${archive.question.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

export function renderArchiveHtml(archive, labels = {}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const parts = [];
  if (archive.question) parts.push(`<h2>${escapeHtml(archive.question)}</h2>`);
  if (archive.entries.length === 0) parts.push(`<p>${escapeHtml(l.none)}</p>`);
  for (const entry of archive.entries) {
    const orientation = entry.orientation === "reversed" ? l.reversed : l.upright;
    parts.push(`<h3>${escapeHtml(entry.label)} — ${escapeHtml(entry.name)} <small>(${escapeHtml(orientation)})</small></h3>`);
    if (entry.keywords?.length) parts.push(`<p><em>${entry.keywords.map(escapeHtml).join(" · ")}</em></p>`);
    if (entry.significance) parts.push(`<p>${escapeHtml(entry.significance)}</p>`);
  }
  parts.push(`<hr><p><small>${escapeHtml(l.deck)}: ${escapeHtml(archive.deckName)} ${escapeHtml(archive.deckVersion)} · ${escapeHtml(l.saved)}: ${escapeHtml(archive.savedAt)}</small></p>`);
  return parts.join("\n");
}
