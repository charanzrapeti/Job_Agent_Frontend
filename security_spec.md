# Security Specification & Payload-First TDD (`JobPulse Studio`)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}`, `/users/{userId}/jobs/{jobId}`, and `/users/{userId}/masterDocuments/{docId}` belongs strictly to `{userId}` where `request.auth.uid == userId` AND `ownerId == request.auth.uid`.
2. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **No PII Storage**: Workspace profiles store only `ownerId`, `displayName`, `nextSerialNumber`, `sampleSeeded`, `createdAt`, and `updatedAt` — no emails, phone numbers, or addresses.
4. **Immutable Core Fields**: `ownerId`, `createdAt`, and `createdByAgent` cannot be modified after creation.
5. **Server Timestamps**: `createdAt` and `updatedAt` must equal `request.time` on creation and update respectively.
6. **Bounded Arrays & Strings**: `documents` per job is strictly bounded to `<= 10` entries; every string has explicit `.size()` limits matching `firebase-blueprint.json`.
7. **Action-Based Updates**: Updates must match one explicit action branch restricting changed keys via `affectedKeys().hasOnly(...)` and wrapping the entire update in `isValid[Entity](incoming())`.
8. **Path Variable Hardening**: Single-document operations (`get`, `create`, `update`, `delete`) validate document IDs with `isValidId()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)
1. **Cross-User Read**: User B attempts `get` / `list` on `/users/userA/jobs`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creates a job.
3. **Shadow Field Injection on Create**: Job create payload includes `"isAdmin": true` (rejected by `hasOnly`).
4. **Shadow Field Injection on Update**: Update payload includes `"approvedBy": "fake"` alongside `humanInputs` (rejected by `affectedKeys().hasOnly`).
5. **Owner Spoofing on Create**: Job create payload sets `"ownerId": "someone_else"`.
6. **Owner Tampering on Update**: Update attempts to change `ownerId` from `userA` to `userB`.
7. **CreatedAt Tampering**: Create supplies a backdated client timestamp instead of `request.time`.
8. **UpdatedAt Omission/Spoof**: Update omits `updatedAt == request.time`.
9. **Resource Poisoning ID**: Creating `/users/userA/jobs/<1500-char-id>` fails `isValidId()`.
10. **Oversized Array Attack**: Job contains `11` entries in `documents` (exceeds `size() <= 10`).
11. **Value Poisoning String Overflow**: Job `title` contains 500 characters (exceeds `maxLength: 200`).
12. **Invalid Enum Injection**: Job sets `stage: "hacked"` or `queueStatus: "superuser"` or MasterDocument sets `category: "exe"`.
