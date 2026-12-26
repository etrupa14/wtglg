"use client";

import { useRouter } from "next/navigation";
import { BatchPhotoUploader } from "@/components/photos/BatchPhotoUploader";
import { confirmStaffUpload, photoProgressAction, requestStaffUpload } from "./actions";

const actions = { requestUpload: requestStaffUpload, confirmUpload: confirmStaffUpload };

export function StaffPhotoUpload({ placeId, placeName, canPublish }: { placeId: string; placeName: string; canPublish: boolean }) {
  const router = useRouter();
  return <BatchPhotoUploader placeId={placeId} placeName={placeName} actions={actions} getProgress={photoProgressAction} canPublish={canPublish} onSettled={() => router.refresh()} />;
}
