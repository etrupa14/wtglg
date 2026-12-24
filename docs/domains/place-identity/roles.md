# Place identity — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest | None directly | Their submission (M6) will be matched in the background | Never sees match candidates |
| Moderator | Runs duplicate checks when creating/editing places; decides new / merge / reject | Planned: ranked candidates with reasons (`"120 m away"`, `"Name similarity 82%"`, `"Same phone: +63…"`) | Gated by `place.edit` / `submission.review` (scoped). No identity UI exists yet. |
| Admin | Same as moderator | Same | — |
| System | Imports (M7) will call `extractIdentifiers` on captions | — | — |

## Permission gates

Identity code has no permission checks of its own: `lib/identity` is pure and `findMatches` / the service trust the caller. Gate the calling server action with `requireCan("place.edit" | "submission.review", { destinationId })` (`web/src/lib/auth/session.ts`, rules in `web/src/lib/permissions.ts`).

## Decision ownership

Plan §2: "Matching suggests; humans decide." The only automatic block is an exact identifier collision (`DuplicateIdentifierError`), and it does not merge: it refuses the write and names the existing place.
