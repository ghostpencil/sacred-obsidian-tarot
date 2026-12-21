// Who may conduct a reading.
//
// These checks decide what the interface OFFERS. They are not the security boundary: the
// Foundry server refuses world-setting writes from users without SETTINGS_MODIFY, and that
// refusal is what actually protects the shared reading (proved in Slice 0).

/** Gamemasters and Assistant GMs may open the console (owner decision, 2026-12-20). */
export const canControl = (user) => user?.isGM === true;

/**
 * True when the world's permission table lets a role below Assistant GM modify world settings.
 * In that configuration an ordinary player could overwrite a reading, so the console refuses
 * to begin one.
 */
export function playersCanWriteSettings() {
  const roles = game.permissions?.SETTINGS_MODIFY;
  if (!Array.isArray(roles)) return true; // unknown configuration: fail closed
  return roles.some((role) => role < CONST.USER_ROLES.ASSISTANT);
}
