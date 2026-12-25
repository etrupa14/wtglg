# Place identity — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest | None directly | Their suggested place is matched in the background (`match_candidates`) | Never sees match candidates |
| Moderator | Sees duplicate candidates while creating a place and on suggested places in the queue; decides new / merge / reject | Ranked candidates with a percentage and reasons (`"120 m away"`, `"Name similarity 82%"`, `"Same phone: +63…"`); links only to places in scope | Gated by `place.edit` (admin form) / `submission.review` (queue), scoped. |
| Admin | Same as moderator | Same | — |
| System | Imports (M7, planned) will call `extractIdentifiers` on a pasted public link | — | — |

## Permission gates

`lib/identity` is pure and `findMatches` has no permission check: callers gate it (`checkDuplicates` uses `requireCanAnywhere("place.edit")`; guest suggestions store the result without showing it). Writes that enforce identity (`createPlace`, `updatePlace`, `mergePlaces`) check `can()` themselves (see [places roles](../places/roles.md)).

## Decision ownership

Plan §2: "Matching suggests; humans decide." The only automatic block is an exact identifier collision (`DuplicateIdentifierError`), and it does not merge: it refuses the write and names the existing place.
