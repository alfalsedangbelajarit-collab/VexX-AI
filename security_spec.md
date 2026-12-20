# VexX AI Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Private PII (`email`, `googleAccountId`) is never readable or listable by any other user.
3. Every conversation under `/users/{userId}/conversations/{conversationId}` must have `ownerId == request.auth.uid == userId`, matching `id == conversationId`, and an existing parent `/users/{userId}` document.
4. `uid`, `ownerId`, `id`, and `createdAt` are immutable after creation.
5. `createdAt` and `updatedAt` must equal server `request.time`.
6. No arbitrary shadow fields (`role`, `isAdmin`, `quota`, `apiKey`) are accepted anywhere.
7. `messages` is strictly bounded (`<= 80` items) so no document exceeds Firestore's 1 MiB limit; binary base64 attachments are never uploaded to Firestore.

## 2. Dirty Dozen Attack Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/u1`
2. Cross-user read of `/users/u2` while signed in as `u1`
3. Unverified email user writing `/users/u1` (`email_verified: false`)
4. Shadow field injection on create `/users/u1` (`{ ..., isAdmin: true }`)
5. UID spoofing on create `/users/u1` (`{ uid: "u2", ... }`)
6. Cross-user conversation creation under `/users/u2/conversations/c1`
7. Path-poisoning conversation ID (> 128 chars or containing spaces/symbols)
8. Oversized title (`title.size() > 120`) or oversized `messages` array (`messages.size() > 80`)
9. Modifying immutable `ownerId` or `createdAt` on conversation update
10. Client-forged timestamp (`updatedAt: "2099-01-01T00:00:00Z"` instead of `request.time`)
11. Listing `/users` collection to enumerate emails
12. Creating a conversation with invalid `mode` (`mode: "superadmin"`)
