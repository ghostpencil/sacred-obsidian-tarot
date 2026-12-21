// Save Reading: writes the revealed part of a reading to a journal entry players can read.
//
// The content is built from the public snapshot only (projectArchive), so nothing private can
// reach the journal. One entry per reading: saving again updates that entry. This module never
// deletes a journal entry.

import { archiveTitle, renderArchiveHtml } from "../core/archive-html.mjs";
import { projectArchive } from "../core/public-projection.mjs";
import { MODULE_ID } from "./constants.mjs";

const PAGE_NAME = "Reading";

export async function saveReading(snapshot, deck) {
  const t = (key) => game.i18n.localize(key);
  const labels = {
    untitled: t("SOT.Archive.Untitled"), reversed: t("SOT.Stage.Reversed"), upright: t("SOT.Stage.Upright"),
    none: t("SOT.Archive.None"), deck: t("SOT.Archive.Deck"), saved: t("SOT.Archive.Saved")
  };
  const archive = projectArchive(snapshot, deck, { now: new Date().toISOString() });
  const content = renderArchiveHtml(archive, labels);
  const flags = { [MODULE_ID]: { sessionId: archive.sessionId, deckId: archive.deckId, deckVersion: archive.deckVersion } };

  const existing = game.journal.find((entry) => entry.getFlag(MODULE_ID, "sessionId") === archive.sessionId);
  if (existing) {
    const page = existing.pages.find((p) => p.type === "text");
    if (page) await page.update({ "text.content": content });
    else await existing.createEmbeddedDocuments("JournalEntryPage", [{ name: PAGE_NAME, type: "text", text: { content, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML } }]);
    return { ok: true, action: "updated", id: existing.id, name: existing.name };
  }
  const entry = await JournalEntry.create({
    name: archiveTitle(archive, labels),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    flags,
    pages: [{ name: PAGE_NAME, type: "text", text: { content, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML } }]
  });
  return { ok: true, action: "created", id: entry.id, name: entry.name };
}
