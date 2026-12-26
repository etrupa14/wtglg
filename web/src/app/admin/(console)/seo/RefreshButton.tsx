"use client";

import { ActionForm, SubmitButton } from "../../_components/ActionForm";
import { refreshSeo } from "./actions";

export function RefreshButton() {
  return (
    <ActionForm action={refreshSeo} className="admin-actions">
      <SubmitButton className="btn btn-secondary btn-sm">Refresh all now</SubmitButton>
    </ActionForm>
  );
}
