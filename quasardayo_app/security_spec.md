# Security Specification: LuminaRP (AI Roleplay Studio)

## 1. Data Invariants
1. **Verified Identity Invariant**: All write operations require an authenticated user with `request.auth.token.email_verified == true`.
2. **PII & Profile Isolation**: A `/users/{userId}` document can only be read, created, or updated by the user whose `request.auth.uid == userId`, and `incoming().uid == userId`.
3. **Character Ownership Invariant**: A `/characters/{characterId}` document can only be read or modified by its creator (`ownerId == request.auth.uid`), with strict field length constraints and tag array bounds (`tags.size() <= 6`).
4. **Session Ownership Invariant**: A `/sessions/{sessionId}` document belongs exclusively to `ownerId == request.auth.uid` and must reference a valid `characterId`.
5. **Relational Master Gate for Messages**: A `/sessions/{sessionId}/messages/{messageId}` document can only be accessed or created if the parent `/sessions/{sessionId}` document exists and its `ownerId == request.auth.uid`, and `incoming().sessionId == sessionId`.
6. **Temporal & Immutable Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates. `updatedAt` must equal `request.time` on both creation and updates. `ownerId` and `uid` are strictly immutable.

## 2. The "Dirty Dozen" Payloads
1. **Unverified Email Spoof**: Authenticated user with `email_verified: false` attempting to create `/users/{uid}`.
2. **Cross-User Profile Read**: User A (`uid: "user_a"`) attempting `get` on `/users/user_b`.
3. **Shadow Field Injection on Profile**: Creating `/users/{uid}` with an undeclared field `isAdmin: true`.
4. **Owner Spoofing on Character Create**: User A creating `/characters/char_1` with `ownerId: "user_b"`.
5. **ID Poisoning Attack**: Creating `/characters/{id}` where `{id}` contains invalid characters or exceeds 128 chars.
6. **Tag Array Overflow**: Creating `/characters/char_1` with `tags` containing 15 items (exceeding max 6) or non-string first element.
7. **Timestamp Forgery on Create**: Creating `/sessions/sess_1` with a past/future client timestamp (`createdAt != request.time`).
8. **Immutable Owner Mutation on Update**: Updating `/sessions/sess_1` to change `ownerId` to another user.
9. **Value Poisoning on Session Update**: Updating `/sessions/sess_1` `title` with a 5,000-character string or a boolean.
10. **Orphaned Message Write**: Creating `/sessions/non_existent_session/messages/msg_1` where parent session does not exist.
11. **Cross-Session Message Injection**: Creating `/sessions/sess_1/messages/msg_1` where `incoming().sessionId == "sess_2"`.
12. **Blanket List Scraping**: Executing a collection `list` query on `/sessions` or `/characters` without filtering `ownerId == request.auth.uid`.
