# Dayo web local

Run `npm install --legacy-peer-deps` and `npm run dev`, then open the URL printed by the server. The default port is 3000. Run `npm run build` to produce the web build.

The web workspace opens without a login. Chats, characters, personas, AI settings and preferences live in IndexedDB, scoped to the browser profile and site origin. Keep the same URL and port to continue using the same data. Clearing the site's browser data removes its workspace. Use localhost or HTTPS with a browser that supports Web Locks. One tab can edit the workspace at a time. Close that tab and reload another tab to continue there.

On first launch, the app copies old local workspace data from localStorage, including the old local-guest workspace. Separate Firebase account caches are left in place. Data from a previous cloud account is not downloaded.

AI generation still sends the necessary prompt and conversation context to the selected provider, directly or through the Dayo server. Add a provider key in the AI settings.

Run `npm run lint`, `npm test`, and `npm run test:roleplay` to verify the local web source.

## Roleplay evaluation

Inspect the three Vietnamese scenarios and request count with `node --import tsx scripts/evaluate-roleplay.mjs --plan`. Set `DAYO_EVAL_MODEL` and `DAYO_EVAL_API_KEY` in the environment. Set `DAYO_EVAL_PROVIDER` to `apiz` for APIZ, or omit it for Gemini. Then run `node --import tsx scripts/evaluate-roleplay.mjs`. Each run makes 60 generation requests, with an output-token cap of 1,500 per request. Transcripts are saved after every turn to the ignored `quality-eval-results` folder.

Compare versions with the same model and scenarios. Review each transcript for player agency and perspective, causal continuity, independent character lives, variety and grounded surprises, and natural pacing. Score each category out of 20 and attach turn numbers to deductions. Treat truncation, repeated reversals and unresolved promised callbacks as evidence to inspect. A successful test run verifies transport and storage behavior. The score comes from reading the generated scenes.

To replay a checkpoint with the same preceding transcript, use `--replay=<report-directory> --turns=everyday:6,mystery:11,confrontation:5`. Replay sends one request per selected scene.
