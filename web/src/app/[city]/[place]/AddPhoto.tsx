"use client";

import { useId, useState } from "react";
import { Camera, X } from "lucide-react";
import "@/styles/photos.css";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import { confirmPhotoUpload, requestPhotoUpload } from "./photo-actions";

const actions = { requestUpload: requestPhotoUpload, confirmUpload: confirmPhotoUpload };

/** "Add a photo" for visitors: a button that opens the uploader inline, right under the photo strip. */
export function AddPhoto({ placeId, placeName }: { placeId: string; placeName: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="add-photo">
      {!open ? (
        <button type="button" className="add-photo-open" aria-expanded={false} aria-controls={panelId} onClick={() => setOpen(true)}>
          <Camera aria-hidden /> Add a photo
        </button>
      ) : (
        <section id={panelId} className="add-photo-panel" aria-label={`Add a photo of ${placeName}`}>
          <div className="add-photo-head">
            <h2>Add a photo</h2>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X aria-hidden /></button>
          </div>
          <PhotoUploader placeId={placeId} actions={actions} />
        </section>
      )}
    </div>
  );
}
