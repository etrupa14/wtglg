# Staff access — data flow

## 1. Request a sign-in link

Trigger: someone submits an email on `/admin/sign-in`.

```mermaid
sequenceDiagram
  actor U as Person
  participant F as SignInForm
  participant A as requestSignIn (server action)
  participant IP as signInIpAllowed
  participant L as requestSignInLink
  participant BA as better-auth magicLink
  participant R as resolveSignInTarget
  participant DB as Postgres
  participant M as sendMail (SMTP)

  U->>F: email
  F->>A: formData
  A->>A: emailSchema (trim, lowercase, valid)
  alt malformed
    A-->>F: field error "Enter a valid email address."
  else well-formed
    A->>IP: client IP (first X-Forwarded-For)
    IP->>IP: 10 / 10 min per IP, in-process
    alt over the IP limit
      IP-->>A: false: send nothing
    else
      A->>L: email
      L->>L: 5 / hour per email, in-process
      alt over the email limit
        L-->>A: return silently
      else
        L->>BA: signInMagicLink(email, callbackURL /admin)
        BA->>DB: insert auth_verifications (15 min token, stored hashed)
        BA->>R: sendMagicLink(email, url)
        R->>DB: find staff_users by email
        alt no row and email == ADMIN_EMAIL and no admin exists
          R->>DB: tx: insert admin (active) + audit staff.bootstrap
        else no row / disabled
          R-->>BA: null (no email)
        end
        BA--)M: void sendMail(signInEmail) (not awaited)
      end
    end
    A-->>F: always "If that address belongs to the team, a sign-in link is on its way."
  end
```

Key points:
- The response is identical for staff, non-staff, disabled staff, rate-limited requests and internal errors (errors are logged by code only, never surfaced). The direct HTTP endpoint `POST /api/auth/sign-in/magic-link` also answers `{ status: true }` for everyone (covered by `access.test.ts`); in production it is limited by better-auth to 5 requests per 10 minutes per IP (429 beyond that).
- The email is sent without awaiting so response time doesn't reveal whether a mail was sent.
- better-auth issues the verification token before calling `sendMagicLink`, so a token row can exist for a non-staff address; it is never mailed and expires after 15 minutes.
- Invited staff get the "You're invited" wording; everyone else gets "Your wtglg sign-in link".

## 2. Click the link (verify → session)

```mermaid
sequenceDiagram
  actor U as Staff
  participant API as /api/auth/magic-link/verify
  participant BA as better-auth
  participant DB as Postgres

  U->>API: GET link (token)
  Note over API: production: 20 per 10 min per IP, else 429
  API->>BA: verify token (once, unexpired)
  alt invalid / expired / used
    BA-->>U: 302 /admin/sign-in?error=...
  else valid
    BA->>DB: mark email_verified
    BA->>BA: session.create.before
    BA->>DB: load staff_users row
    alt missing or disabled
      BA-->>U: no session (refused)
    else
      BA->>DB: insert staff_sessions
      BA->>DB: session.create.after: status invited→active
      BA-->>U: 302 /admin + session cookie
    end
  end
```

`disableSignUp: true` means a valid token for an unknown email cannot create a user. A disabled member who already had a link in their inbox still gets no session.

## 3. Every admin request

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant S as AdminShell / page / action
  participant G as getStaff (cached per request)
  participant DB as Postgres

  B->>P: GET /admin/...
  alt no session cookie (and not /admin/sign-in)
    P-->>B: redirect /admin/sign-in
  else
    P->>S: continue
    S->>G: requireStaff()
    G->>DB: getSession + loadStaff (user + staff_scopes)
    alt no session / not active
      S-->>B: redirect /admin/sign-in
    else
      S->>S: requireCan(action, { destinationId }) → can(), or requireCanAnywhere(action) on list pages
      alt not allowed
        S-->>B: 404 (notFound)
      else
        S-->>B: page / action result
      end
    end
  end
```

Role, status and scopes are read fresh from the DB on every request, so a role change or disable applies on the next request.

## 4. Invite a staff member (admin)

```mermaid
sequenceDiagram
  actor A as Admin
  participant SA as staff/actions.invite
  participant IS as inviteStaff
  participant DB as Postgres
  participant L as requestSignInLink

  A->>SA: name, email, role
  SA->>SA: requireCan("staff.manage"), inviteSchema
  SA->>IS: actor, input
  IS->>IS: can(actor, "staff.manage")
  IS->>DB: tx: insert staff_users (status invited, invited_by_id) ON CONFLICT(email) DO NOTHING
  alt email exists
    IS-->>SA: "That email is already on the team." (field email)
  else
    IS->>DB: audit staff.invite
    SA->>L: send first link (invited wording), awaitSend: true
    alt SMTP failed
      SA-->>A: "Invited x, but the email could not be sent. Ask them to request a link on the sign-in page."
    else
      SA-->>A: "Invited x. They'll get an email with a sign-in link."
    end
  end
```

The invitee becomes `active` on their first successful sign-in (flow 2).

## 5. Change role / disable / re-enable (admin)

- `changeRole(actor, staffId, role)` — refuses self; locks every admin row (id order), then the target row (`FOR UPDATE`); no-op if unchanged; refuses to demote the last active admin; otherwise updates and writes `staff.role_change` with before/after role.
- `setDisabled(actor, staffId, true)` — refuses self; locks the admin rows the same way and refuses to disable the last active admin; sets `disabled`, **deletes all of the member's `staff_sessions`** in the same transaction, writes `staff.disable`.
- `setDisabled(actor, staffId, false)` — sets `active` if `email_verified` (they have signed in before), else back to `invited`; writes `staff.enable`.

All three return `{ ok: false, error }` instead of throwing; the Staff page shows the error and revalidates `/admin/staff` on success.

## 6. Sign out

`signOut` server action (`web/src/app/admin/actions.ts`) → `auth.api.signOut` (deletes the session, clears the cookie) → redirect `/admin/sign-in`. Not audited.
