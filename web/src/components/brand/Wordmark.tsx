import { PoseLg } from "./Poses";

/**
 * "wtggrlg" in its three beats: wtg (where to go), gr (get ready), lg (let's go). `plain` drops the colours for
 * dense, utilitarian places such as the admin console. Uses `<b>` so it isn't caught by `.wordmark span` rules.
 */
export function Wordmark({ plain = false }: { plain?: boolean }) {
  return (
    <b className={plain ? "wm wm-plain" : "wm"} role="img" aria-label="wtggrlg">
      <b className="wm-wtg" aria-hidden>wtg</b>
      <b className="wm-gr" aria-hidden>gr</b>
      <b className="wm-lg" aria-hidden>lg</b>
    </b>
  );
}

/** The header lockup: the scramble mark next to the wordmark. The link supplies the accessible name. */
export function BrandLockup() {
  return (
    <>
      <PoseLg height={36} />
      <Wordmark />
    </>
  );
}
