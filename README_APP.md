# Dayo web local

Run `npm install --legacy-peer-deps` and `npm run dev`, then open the URL printed by the server. The default port is 3000. Run `npm run build` to produce the web build.

The web workspace opens without a login. Chats, characters, personas, AI settings and preferences live in IndexedDB, scoped to the browser profile and site origin. Keep the same URL and port to continue using the same data. Clearing the site's browser data removes its workspace. Use localhost or HTTPS with a browser that supports Web Locks. One tab can edit the workspace at a time. Close that tab and reload another tab to continue there.

On first launch, the app copies old local workspace data from localStorage, including the old local-guest workspace. Separate Firebase account caches are left in place. Data from a previous cloud account is not downloaded.

AI generation still sends the necessary prompt and conversation context to the selected provider, directly or through the Dayo server. Add a provider key in the AI settings.

Run `npm run lint`, `npm test`, and `npm run test:roleplay` to verify the local web source.
