import { Check, EyeOff, Mail } from "lucide-react";
import type { Decision } from "@/lib/invites/schemas";

const CONTACT_EMAIL = "hello@wtggrlg.com";

/**
 * "Thanks, here's what happens next". Shown right after the business answers and whenever the link is
 * opened again later, so a refresh never loses it. Works on the server and in the browser (no hooks).
 */
export function Confirmation({
  decision,
  published,
  photosPublished,
  placeName,
  respondedOn,
}: {
  decision: Decision;
  published: boolean;
  photosPublished: number;
  placeName: string;
  respondedOn?: string;
}) {
  const title =
    decision === "approve" ? (published ? `${placeName} is live` : "Thank you, you're all set") : decision === "changes" ? "Thanks, we got your changes" : "Understood. We won't list you";
  const next: string[] =
    decision === "approve"
      ? [
          published ? "Your listing is on wtggrlg for travellers planning their trip." : "We'll publish your listing after a quick final check.",
          photosPublished > 0 ? `${photosPublished} photo${photosPublished > 1 ? "s are" : " is"} showing with your listing, credited to you.` : "We only show the photos you said are OK.",
          "Photos you unticked stay private.",
          "Changed your mind? Write to us any time and we'll update or remove it.",
        ]
      : decision === "changes"
        ? ["Our team will review your changes, usually within a few days.", "We'll publish once they're in. Nothing goes live before that.", "If we have a question, we'll reach you on the contact you gave."]
        : [`${placeName} won't appear on wtggrlg. If it was visible, we've taken it down.`, "Your photos won't be used.", "Changed your mind later? Just write to us."];
  return (
    <section className="bi-done" role="status" aria-live="polite">
      <span className={`bi-done-icon ${decision === "decline" ? "bi-done-quiet" : ""}`} aria-hidden>{decision === "decline" ? <EyeOff /> : <Check />}</span>
      <h1 className="bi-h1">{title}</h1>
      {respondedOn && <p className="bi-sub">You answered on {respondedOn}.</p>}
      <h2 className="bi-h3">What happens next</h2>
      <ul className="bi-next">
        {next.map((line) => <li key={line}><Check aria-hidden /> {line}</li>)}
      </ul>
      <a className="btn btn-secondary" href={`mailto:${CONTACT_EMAIL}`}><Mail aria-hidden /> Contact us</a>
      <p className="bi-fine">{CONTACT_EMAIL}</p>
    </section>
  );
}
