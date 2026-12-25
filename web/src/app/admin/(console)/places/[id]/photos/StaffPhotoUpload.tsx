"use client";

import { useRouter } from "next/navigation";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import { confirmStaffUpload, requestStaffUpload } from "./actions";

const actions = { requestUpload: requestStaffUpload, confirmUpload: confirmStaffUpload };

export function StaffPhotoUpload({ placeId }: { placeId: string }) {
  const router = useRouter();
  return (
    <PhotoUploader
      placeId={placeId}
      actions={actions}
      showCredit
      successMessage="Uploaded. It's pending until you approve it below."
      onDone={() => router.refresh()}
    />
  );
}
