// Turns a public snapshot into the data the stage template renders. Pure: no Foundry, no DOM.
// It reads the public snapshot and the public deck catalog only, so a concealed slot can never
// carry a name, image or orientation into the page.

import { partitionSlots } from "../core/public-projection.mjs";

/**
 * @param {object|null} snapshot Validated public snapshot
 * @param {object} deck Validated deck
 * @param {object} paths From createAssetPaths()
 */
export function buildStageView(snapshot, deck, paths) {
  if (!snapshot || snapshot.phase !== "active") return { active: false, question: "", groups: [] };
  const withMeaning = snapshot.presentation.showSignificance;
  const view = (slot) => {
    if (slot.revealed !== true) return { id: slot.id, label: slot.label, revealed: false };
    const card = deck.getCard(slot.cardId);
    const reversed = slot.orientation === "reversed";
    const out = {
      id: slot.id,
      label: slot.label,
      revealed: true,
      name: card.name,
      image: paths.face(card.id),
      fallbackImage: paths.original(card.id),
      reversed,
      family: card.suggestedEffectFamily
    };
    if (withMeaning) {
      // Reversed cards show the supplied reversed keywords, never the upright significance.
      out.keywords = (reversed ? card.reversedKeywords : card.keywords).join(" · ");
      if (!reversed) out.significance = card.significance;
    }
    return out;
  };
  const { spread, clarifiers } = partitionSlots(snapshot);
  const groups = [{ kind: "spread", slots: spread.map(view) }];
  if (clarifiers.length) groups.push({ kind: "clarifiers", slots: clarifiers.map(view) });
  return {
    active: true,
    layoutId: snapshot.layoutId,
    question: snapshot.publicQuestion,
    back: paths.back,
    fallbackBack: paths.originalBack,
    groups
  };
}
