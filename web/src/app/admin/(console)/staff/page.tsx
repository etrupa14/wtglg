import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { requireCan } from "@/lib/auth/session";
import { ActionForm, SelectField, SubmitButton, TextField } from "../../_components/ActionForm";
import { listSuggesters } from "@/lib/guests/suggesters";
import { invite, inviteSuggester, updateRole, updateStatus } from "./actions";

export const metadata: Metadata = { title: "Staff" };

const ROLE_OPTIONS = [
  { value: "collaborator", label: "Collaborator" },
  { value: "moderator", label: "Moderator" },
  { value: "admin", label: "Admin" },
] as const;

export default async function StaffPage() {
  const me = await requireCan("staff.manage");
  const [staff, suggesters] = await Promise.all([db.select().from(user).orderBy(asc(user.createdAt)), listSuggesters()]);

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Staff</h1>
      </div>

      <section className="admin-card" aria-labelledby="invite-h">
        <h2 className="admin-h2" id="invite-h">Invite someone</h2>
        <ActionForm action={invite} className="admin-stack">
          <div className="admin-grid">
            <TextField name="name" label="Name" autoComplete="off" />
            <TextField name="email" label="Email" type="email" autoComplete="off" />
            <SelectField name="role" label="Role" options={ROLE_OPTIONS} initial="collaborator" />
          </div>
          <p className="help">Collaborators add places and photos for you to review. Moderators can also publish. Admins can do everything.</p>
          <div className="admin-actions"><SubmitButton>Send invite</SubmitButton></div>
        </ActionForm>
      </section>

      {suggesters.length > 0 && (
        <section className="admin-card" aria-labelledby="suggesters-h">
          <h2 className="admin-h2" id="suggesters-h">People who suggest places</h2>
          <p className="help">They sent places and left an email. Like what they send? Invite them as a collaborator. The email isn&apos;t verified until they sign in.</p>
          <ul className="as-list">
            {suggesters.map((s) => (
              <li key={s.email} className="staff-suggester">
                <span className="as-place-text">
                  <span className="as-row-name">{s.nickname ?? "No nickname"}</span>
                  <span className="as-row-meta">{s.email} · {s.suggested} suggested, {s.approved} approved</span>
                </span>
                <ActionForm action={inviteSuggester} className="admin-inline-form">
                  <input type="hidden" name="email" value={s.email} />
                  <input type="hidden" name="name" value={s.nickname ?? ""} />
                  <SubmitButton className="btn btn-secondary btn-sm">Invite as collaborator</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {staff.map((s) => {
              const isMe = s.id === me.id;
              return (
                <tr key={s.id}>
                  <td>{s.name}{isMe && <span className="admin-muted"> (you)</span>}</td>
                  <td>{s.email}</td>
                  <td>
                    {isMe ? (
                      <span className={`badge badge-${s.role}`}>{s.role}</span>
                    ) : (
                      <ActionForm action={updateRole} className="admin-inline-form">
                        <input type="hidden" name="staffId" value={s.id} />
                        <select name="role" className="input admin-input-sm" defaultValue={s.role} aria-label={`Role for ${s.name}`}>
                          {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                        <SubmitButton className="btn btn-secondary btn-sm">Save</SubmitButton>
                      </ActionForm>
                    )}
                  </td>
                  <td><span className={`badge badge-${s.status}`}>{s.status}</span></td>
                  <td>
                    {isMe ? (
                      <span className="admin-muted">—</span>
                    ) : (
                      <ActionForm action={updateStatus} className="admin-inline-form">
                        <input type="hidden" name="staffId" value={s.id} />
                        <input type="hidden" name="to" value={s.status === "disabled" ? "enable" : "disable"} />
                        <SubmitButton className={s.status === "disabled" ? "btn btn-secondary btn-sm" : "btn btn-danger btn-sm"}>
                          {s.status === "disabled" ? "Re-enable" : "Disable"}
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
