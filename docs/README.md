# Documentation

wtggrlg ("Where to go, get ready, let's go") is a community-driven, mobile-first places app for the Philippines.
Start with the [repo README](../README.md) for what it does, the milestone status and the quick start.

## Guides

| Doc | Read it when |
|---|---|
| [setup.md](setup.md) | Running the app locally: services and ports, every environment variable, database workflow, tests, design tokens, background jobs, signing in, secrets policy, common problems |
| [architecture.md](architecture.md) | Understanding how it fits together: system diagram, read/write/photo/sign-in flows, duplicate detection, data model, key decisions, security and privacy, known limitations |
| [deployment.md](deployment.md) | Getting to production on AWS: what runs where, the one-time checklist, cost notes |

## Runbooks next to the code

| Doc | Covers |
|---|---|
| [../deploy/README.md](../deploy/README.md) | First-time server setup, deploy, rollback, backup and restore, rotating secrets, logs |
| [../infra/README.md](../infra/README.md) | Terraform apply steps and the monthly cost estimate |

## Plans

| Doc | Covers |
|---|---|
| [plans/mvp-build-plan.md](plans/mvp-build-plan.md) | The MVP plan: roles, key design decisions, stack, data model, milestones M0–M7, open questions. Written before the code; where they differ, the code wins (e.g. the code uses better-auth, not Auth.js, and a `destinations` table, not `cities`) |

## Domain docs

Per-domain docs live in [domains/](domains/README.md); the index there lists each domain and its status:
places, place-identity, moderation, photos, community-submissions, source-ingestion, discovery, trip-plans,
guest-sessions, staff-access, cities (destinations).

## Design system

Colours, type, spacing and components: <https://claude.ai/artifact/WQF8BPXLkTM2mN8vx1EgNC>. The tokens used by the app are
in `web/design/tokens.json` (see [setup.md](setup.md#design-tokens-and-styles)).
