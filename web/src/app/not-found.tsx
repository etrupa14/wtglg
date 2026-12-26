import Link from "next/link";
import { PoseWtg } from "@/components/brand/Poses";

export default function NotFound() {
  return (
    <div className="wrap">
      <div className="empty">
        <PoseWtg height={120} />
        <h1 className="title-3">We couldn’t find that place</h1>
        <p className="body-sm">It may not be approved yet, or the link is wrong.</p>
        <Link href="/" className="btn btn-primary">Where are you going?</Link>
      </div>
    </div>
  );
}
