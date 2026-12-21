# Handoff validation
- All 22 card faces plus card back match the accepted deck PNGs byte-for-byte and are verified as 1024×1536 PNGs. The deck manifest is unchanged.
- All 10 original procedural OGG files decode via ffmpeg. Draft mix is not human auditioned/mastered.
- Prototype JavaScript passes Node syntax checking. Node state tests (minimal mocked DOM adapter) pass for preparation validation, concealed public slot data, idempotent reveal, reversed orientation, unique clarifiers, revealed-only record, all four spreads, and non-repeating random draws.
- Full browser smoke test included (tools/test-prototype.py). Browser rendering and actual interactive/audio playback were not verified here because the available Chromium launcher has no underlying browser binary. Run with Playwright Chromium installed; optionally specify the executable via CHROMIUM.
- No Foundry runtime or multi-client permission, journal, socket, persistence, or deployment tests have been run. These are mandatory implementation tasks and owner approval gates.
