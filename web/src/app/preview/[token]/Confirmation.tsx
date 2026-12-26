import { Check, EyeOff, Mail } from "lucide-react";
import type { InviteKind } from "@/lib/invites/messages";
import type { Decision } from "@/lib/invites/schemas";

const CONTACT_EMAIL = "hello@wtggrlg.com";

/**
 * "Thanks, here's what happens next". Shown right after the business answers and whenever the link is
 * opened again later, so a refresh never loses it. Works on the server and in the browser (no hooks).
 */
export function Confirmation({
  kind = "ask_first",
  decision,
  published,
  photosPublished,
  placeName,
  respondedOn,
}: {
  kind?: InviteKind;
  decision: Decision;
  published: boolean;
  photosPublished: number;
  placeName: string;
  respondedOn?: string;
}) {
  if (kind === "published") return <LiveConfirmation decision={decision} photosPublished={photosPublished} placeName={placeName} respondedOn={respondedOn} />;
  const title =
    decision === "approve" ? (published ? `${placeName} is live` : "Thank you, you're all set") : decision === "changes" ? "Thanks, we got your changes" : "Understood. We won't list you";
  const next: string[] =
    decision === "approve"
      ? [
          published ? "Your place is up on wtggrlg. People around here can find it now." : "We'll publish your listing after a quick final check.",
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

/** The same, for a place that was already live ("Already published" link). Take it down has happened by the time this shows. */
function LiveConfirmation({ decision, photosPublished, placeName, respondedOn }: { decision: Decision; photosPublished: number; placeName: string; respondedOn?: string }) {
  const title = decision === "approve" ? "Thanks! You're all set" : decision === "changes" ? "Thanks, we got your changes" : `Done. ${placeName} is off wtggrlg`;
  const next: string[] =
    decision === "approve"
      ? [
          "Your page stays up, just as you saw it.",
          photosPublished > 0 ? `${photosPublished} photo${photosPublished > 1 ? "s are" : " is"} showing on your page, credited to you.` : "We only show the photos you said are OK.",
          "Photos you unticked come down.",
          "Changed your mind? Write to us any time and we'll fix it or take it down.",
        ]
      : decision === "changes"
        ? ["We'll check your changes and update the page, usually within a few days.", "Your page stays up as it is until then.", "If we have a question, we'll reach you on the contact you gave."]
        : [
            "We took your page down just now. It's off our lists and our map.",
            "Search engines can take a few days to catch up.",
            "We won't use your photos.",
            "No hard feelings. If you ever want back on, just write to us. Salamat!",
          ];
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
