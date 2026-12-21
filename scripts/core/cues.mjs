// Decides which single sound cue and visual effect a live change calls for. Pure: it reads two
// public snapshots and the public deck catalog. Each client runs this locally for each accepted
// live revision, so a cue is played once per client and never broadcast.

export const AMBIENT_CUE = "ambient-crystal";
const NOTHING = Object.freeze({ cue: null, ambient: "stop", effect: null });

/**
 * @param {object|null} previous The snapshot this client showed before the change
 * @param {object|null} snapshot The newly accepted snapshot
 * @returns {{cue: string|null, ambient: "start"|"keep"|"stop", effect: object|null}}
 */
export function planCue(previous, snapshot, deck) {
  if (!snapshot || snapshot.phase === "idle") return { ...NOTHING };
  const wasActive = previous?.phase === "active";
  const sounds = snapshot.presentation.soundsEnabled;
  const effects = snapshot.presentation.effectsEnabled;

  if (snapshot.phase !== "active") {
    // Closing sound only for a reading this client was actually showing.
    return { cue: wasActive && sounds ? "close" : null, ambient: "stop", effect: null };
  }

  const event = snapshot.lastEvent;
  const isNewReading = !wasActive || previous.sessionId !== snapshot.sessionId;
  if (isNewReading || event.kind === "begin") {
    return { cue: sounds ? "deal" : null, ambient: sounds ? "start" : "stop", effect: effects ? { kind: "deal" } : null };
  }
  const ambient = sounds ? "keep" : "stop";
  if (event.kind === "reveal") {
    const slot = snapshot.slots.find((s) => s.id === event.slotId);
    const family = deck.getCard(slot?.cardId)?.suggestedEffectFamily ?? null;
    return {
      cue: sounds ? family ?? "reveal" : null, // the family cue, or the neutral reveal: never both
      ambient,
      effect: effects ? { kind: "reveal", slotId: event.slotId, family } : null
    };
  }
  if (event.kind === "clarifier") {
    return { cue: sounds ? "deal" : null, ambient, effect: effects ? { kind: "deal", slotId: event.slotId } : null };
  }
  return { cue: null, ambient, effect: null };
}
