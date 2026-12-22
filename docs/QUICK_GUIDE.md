# Sacred Obsidian — The Emperor's Tarot: quick guide

For the GM running readings, and for players watching them. The module adds a reading ceremony
only: it changes no scenes, tokens, actors, rules or Foundry's own sound settings.

## Install and switch on (GM)

1. Install the module (from its manifest URL, or by unpacking the ZIP into `Data/modules/`).
2. In the world: **Game Settings → Manage Modules**, tick **Sacred Obsidian — The Emperor's Tarot**, save. Foundry reloads.
3. Leave **Configure Permissions → Modify Configuration Settings** limited to Assistant GM and above (Foundry's default). If players are allowed to change world settings, the console refuses to start readings and says why.
4. Optional: in **Configure Settings → Sacred Obsidian**, set **When a reading ends** to *Ask each time* (default), *Always save to the journal* or *Never save*, and **Chance of a reversed card** to 25%, 33% (default) or 50%.

## Run a reading (GM or Assistant GM)

1. Press **Shift+G**, or open the **Token Controls** group in the left toolbar and click the **eye** icon (*Sacred Obsidian: GM Console*).
2. Choose a **Spread**. The default is **Four Cardinals** (Preeminent Cardinal, Signifier, Opposition, Final Signifier). You can also pick Single Omen, Threefold or Five-Card Cross.
3. Choose the **Deck**: the **Full deck** of 78 cards (default) or **Major Arcana only** (22). Random draws, the prepared-card lists and clarifiers all use the deck you choose, and a reading keeps it until it ends. Players are not told which you chose.
4. Type a **Question or title** if you want one. Players see it.
5. Choose how the cards are drawn:
   - **Random** shuffles a fresh deck.
   - **Prepared** lets you choose a card for each position, and optionally mark it reversed. The lists are grouped: Major Arcana, then each suit from Ace to King. A card chosen for one position is greyed out in the others.
   Players never see which you chose, or that you prepared anything.
6. Optional: **Allow reversed cards** (the box shows the chance set in Configure Settings; each randomly drawn card is reversed independently at that chance); turn off **Show keywords and significance**, **Visual effects** or **Sounds**.
7. Click **Begin Reading** and confirm. Every player's stage opens with the cards face down.
8. Turn cards over by clicking a face-down card on your stage, with **Reveal** on a position in the console, or with **Reveal Next** to go in spread order. Only you can see the private order in the console.
9. **Add Clarifier** deals up to three extra face-down cards from the unused cards of the reading's deck. Choose a specific card or leave it random.
10. **Save Reading** writes the revealed cards to a journal entry that players can read. Saving again updates the same entry.
11. **End Reading** clears the table for everyone, revealed cards included; afterwards only a saved journal entry keeps them. What you are offered depends on **When a reading ends**:
    - *Ask each time*: **Save and End** or **End without Saving**.
    - *Always save*: **Save and End** only.
    - *Never save*: **End Reading** only.
    Cards that were never revealed are never shown or saved.

Interpretation is yours. The module shows the approved card names, keywords and significances and nothing more.

### If something goes wrong

- **You reloaded, crashed or came back for the next session.** In the same browser on the same computer, the reading resumes by itself with its hidden cards; a notice says so. The cards are kept only in that browser, never in the world, so players cannot read them. Clearing that browser's site data discards the copy.
- **You opened the world from another computer or browser.** That browser has no copy of the hidden cards. The console says so and offers **Save Reading** (what was revealed) and **Abandon Reading** (clears the table without revealing anything; it follows the same save preference as End). Go back to the original browser to carry on instead.
- **The GM running the reading has left.** Another GM sees *Another GM is conducting this reading* and can **Abandon Reading** to clear it.
- **Two GMs act at the same moment.** Every screen settles on whatever the server kept. If your action was overruled, the console simply shows the new state.

## Watch a reading (players)

- The stage opens by itself when a reading begins. Close it whenever you like. To reopen it, press **Shift+O**, or click the **gem** icon (*Sacred Obsidian: Reopen Reading*) in the Token Controls group. Closing it affects only you.
- If your browser holds sound back, click **Enable Sound** once.
- Your own controls at the top of the stage are mute, volume and **Reduce motion**. They affect only your screen and never change Foundry's own volume settings.
- Each revealed card shows its name underneath; hover over a card to see its position. Click (or press Enter on) a revealed card to see it larger with its position, orientation, keywords and significance. Escape closes it.
- If the reading is bigger than the window, scroll the table.

## No active scene?

Foundry ignores toolbar clicks while no scene is active, so the eye and gem buttons do nothing then. Use the shortcuts instead: **Shift+G** for the GM console, **Shift+O** to reopen the stage. A reading the GM begins still appears for everyone. Shortcuts can be changed in **Configure Controls**. If you prefer a hotbar button, make a **Script** macro:

- GM console: `game.modules.get("sacred-obsidian-tarot").api.openConsole()`
- Reopen the stage (players): `game.modules.get("sacred-obsidian-tarot").api.openStage()`

## Switching it off or removing it

1. **End or abandon any reading first.**
2. Untick the module in **Manage Modules**. Saved reading journals remain ordinary journal entries and stay readable without the module.
3. If you switch it off mid-reading anyway, nothing is lost. When you switch it back on, players see that reading again. In the browser that ran it, it resumes; elsewhere the console offers **Abandon Reading** to clear it.
4. Uninstalling removes only the module's own files. Its two world settings (the public table, which holds no cards once a reading has ended, and the save preference) stay in the world database and are ignored while the module is off.
