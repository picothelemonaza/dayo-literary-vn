# Dayo

Private testing app. Firebase Auth identifies each account; Firestore and browser caches are separated by UID. AI keys are supplied by the user, never saved in Firestore.

## Configure

1. Use the Firebase project matching `firebase-applet-config.json`; enable Email/Password in Firebase Authentication.
2. Create the first owner's email/password account in Firebase Console.
3. Copy `.env.example` to `.env` for local development. On Vercel, set the same variables in the project environment:
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: service-account JSON, server only. Never prefix this with `VITE_`.
   - `FIREBASE_WEB_API_KEY`: web API key matching the client project.
   - `DAYO_FIREBASE_ADMIN_EMAIL`: first owner's email. Set this before their first app sign-in.
   - `FIREBASE_ACCOUNT_EMAIL_DOMAIN`: optional; defaults to `dayo.invalid` for username-only accounts.
4. Add the website hostname to Firebase Authentication's authorized domains.
5. Deploy rules to the explicit matching project: `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`.
6. Run `npm install --legacy-peer-deps` then `npm run dev`. Default local port: 3003. No port implicitly disables Firestore.

Sign in using the owner's email. Their first successful sign-in creates the account profile with admin role. Create the other testing accounts through Account settings; they sign in using their issued username. Changing the bootstrap email later does not promote an existing profile.

For other users created manually in Firebase Console, add their emails to `DAYO_FIREBASE_ALLOWED_EMAILS` (comma-separated) before their first sign-in. Public Firebase sign-up alone does not grant app access.

## Vercel

This folder already contains `vercel.json` and a project link. Set all required server variables for the intended environment, then deploy through the linked Vercel project. A rebuild/redeploy is needed after changing server variables. Do not publish a service-account JSON or `.env` file.

`package.json` pins `jwks-rsa` through an override: the tested Vercel Node 26 function failed with `ERR_REQUIRE_ESM` when `jwks-rsa@4.1.0` required `jose@6`. Recheck this override before removing it.

## Checks

```text
npm run lint
npm run build
npm run test:roleplay
node --import tsx --test firebaseAccountRoutes.test.ts src/accountService.test.ts firestore.rules.test.ts
firebase emulators:exec --config firebase.emulator.json --project demo-dayo-isolation --only auth,firestore "node --import tsx --test firestore.emulator.test.ts firebase.integration.test.ts"
```

Emulator tests never target a live Firebase project. They require Java and Firebase CLI. The same `firestore.rules` is used for emulator tests and deployment.

## Existing local data

Old unscoped `dayo_*` browser entries are preserved but not automatically assigned to whoever signs in first. New data uses `dayo_account:<UID>:dayo_*`. Import old exports only while signed in as their verified owner. Explicit `?nodb=1` is a local-only workspace option, not an authentication bypass.

## Story continuity

Roleplay requests share context selection between direct AI calls and the server proxy. Sessions may store `storyMode`, `currentWorld` and `narrativeMemory`; older sessions remain compatible. Metadata is an aid to continuity, not a guarantee that the model remembers every event or that a character knows every recorded fact.

Editing a response removes that response's generated structured metadata rather than silently keeping facts that may no longer match the edited prose. Explicit notes and world-state tags in existing messages retain their existing behavior.

Long histories use a character budget, preserving recent turns and labeled excerpts/notes. This is deterministic trimming, not an AI-generated semantic summary. The existing API-key flow performs no extra paid summarization call. Structured story metadata is a model-produced, fallible aid stored alongside each selected response variant; older messages remain unchanged. Only explicit, narrowly detectable inconsistencies trigger warnings; warnings do not rewrite responses and cannot establish that a story is correct.
