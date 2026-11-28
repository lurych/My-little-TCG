# Legends of Equestria — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Master Gate & Ownership**: A `private/account` or `saves/primary` document under `/users/{userId}` can only be created, read, or updated when the parent `/users/{userId}` document exists and its `uid` matches `request.auth.uid` (or the caller is a verified admin).
2. **PII Isolation**: Sensitive user PII (`email`, `photoUrl`) MUST live exclusively in `/users/{userId}/private/account` and is readable ONLY by the document owner (`request.auth.uid == userId`) or a verified admin. Non-owners are strictly denied.
3. **Identity & Role Integrity**: Users can NEVER write to `/admins/{adminId}`, NEVER inject `role` or `isAdmin` fields into `/users/{userId}`, and NEVER set `uid` to another user's UID.
4. **Verified Authentication**: All standard write operations require `request.auth != null && request.auth.token.email_verified == true`.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable forever; `updatedAt` must equal `request.time` on both creation and update.
6. **Path & Volumetric Bounds**: All path IDs match `^[a-zA-Z0-9_\-]+$` (`size <= 128`). Every string enforces explicit `.size()` bounds matching `firebase-blueprint.json`.
7. **Zero Client Query Trust**: Listing `/users`, `/users/{userId}/private`, and `/admins` is denied; listing `/users/{userId}/saves` requires `resource.data.uid == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return `PERMISSION_DENIED`)

1. **Unauthenticated Write**: Creating `/users/alice` with `auth = null`.
2. **Unverified Email Spoof**: Creating `/users/alice` with `email = "lukerych@gmail.com"` and `email_verified = false`.
3. **Identity Spoofing**: Authenticated user `bob` creating `/users/alice` or setting `{ uid: "alice" }` inside `/users/bob`.
4. **Shadow Field / Privilege Escalation**: Creating or updating `/users/alice` with ghost field `{ isAdmin: true, role: "superadmin" }`.
5. **Admin Collection Self-Escalation**: Authenticated user `alice` writing `/admins/alice`.
6. **Cross-User PII Read**: Authenticated user `bob` reading `/users/alice/private/account`.
7. **Orphaned Subcollection Write**: User `alice` writing `/users/alice/saves/primary` when parent `/users/alice` does not exist.
8. **Path Variable Poisoning**: Requesting `/users/invalid..path$1234` or a 200-character ID.
9. **Volumetric String Overflow**: Setting `displayName` to a 500-character string (`maxLength: 48`) or `email` to a 400-character string (`maxLength: 254`).
10. **Value Poisoning on Update**: Updating allowed key `level` on `/users/alice` with a string `"999"` or out-of-range `-5` instead of valid number `1..999`.
11. **Immortal Field Tampering**: Updating `/users/alice` and modifying `createdAt` or `uid`.
12. **Client Timestamp Forgery**: Creating or updating `/users/alice/saves/primary` with a backdated client timestamp (`updatedAt != request.time`).
