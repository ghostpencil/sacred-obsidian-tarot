// Resolves card image URLs. The approved PNGs named in the deck manifest are the default. An
// optional runtime map may point individual files at smaller derivatives (for example WebP)
// without touching the manifest; the originals always stay reachable.

const SAFE_DERIVATIVE = /^(?!\/)(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9._\-/]+\.(webp|png)$/;

export function createAssetPaths(deckPath, deck, runtime) {
  const listed = runtime !== null && typeof runtime === "object" && runtime.derivatives !== null && typeof runtime.derivatives === "object" ? runtime.derivatives : {};
  const resolve = (source) => {
    const derived = Object.hasOwn(listed, source) ? listed[source] : null;
    return `${deckPath}/${typeof derived === "string" && SAFE_DERIVATIVE.test(derived) ? derived : source}`;
  };
  return Object.freeze({
    back: resolve(deck.cardBack),
    /** URL to show for a card face, or null for an unknown card. */
    face: (cardId) => {
      const card = deck.getCard(cardId);
      return card ? resolve(card.image) : null;
    },
    /** URL of the approved original, used as the fallback if a derivative fails to load. */
    original: (cardId) => {
      const card = deck.getCard(cardId);
      return card ? `${deckPath}/${card.image}` : null;
    },
    originalBack: `${deckPath}/${deck.cardBack}`
  });
}
