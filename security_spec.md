# RAMBU PRO — Firestore Security Specification

## Data Invariants
1. **Profiles (`/profiles/{userId}`)**: Private PII (email) readable and writable ONLY by the matching verified owner (`request.auth.uid == userId`). No `list` access.
2. **Projects (`/projects/{projectId}`)**: Private workspace docs owned by `user_id == request.auth.uid`. `list` requires `resource.data.user_id == request.auth.uid`. Immortal fields: `user_id`, `created_at`.
3. **Versions (`/projects/{projectId}/versions/{versionId}`)**: Immutable snapshots gated by the parent project's `user_id == request.auth.uid`. No `update`.
4. **Messages (`/projects/{projectId}/messages/{messageId}`)**: Immutable chat history gated by the parent project's `user_id == request.auth.uid`. No `update`.
5. **Published Apps (`/published_apps/{slug}`)**: Public `get` only (NO `list` scraping), zero PII (no email or prompt). Write/delete strictly requires the source `/projects/{project_id}` to exist and belong to `request.auth.uid`.

## Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/profiles/{uid}` or `/projects/{pid}`.
2. Cross-user `get` on `/profiles/{otherUid}` (PII leak).
3. Unscoped `list` query on `/projects` without `where('user_id', '==', auth.uid)`.
4. Unscoped `list` query on `/published_apps` (scraping).
5. Creating a profile with `user_id` set to another user's UID.
6. Creating a project with a ghost field (`isAdmin: true`).
7. Creating a project with a forged past/future `created_at` timestamp instead of `request.time`.
8. Updating a project to change `user_id` or `created_at`.
9. Updating a project with a `name` exceeding 80 characters or invalid type (`name: 123`).
10. Creating a version or message under another user's `projectId`.
11. Updating an immutable version snapshot or chat message.
12. Publishing a `/published_apps/{slug}` referencing a nonexistent or foreign `project_id`, or injecting `email` PII into it.
