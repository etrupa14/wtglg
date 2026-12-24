import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth/session";
import { SignInForm } from "./SignInForm";

export default function SignInPage({ searchParams }: PageProps<"/admin/sign-in">) {
  return (
    <div className="admin-auth">
      <div className="admin-auth-card">
        <p className="wordmark">wtggrlg <span>staff</span></p>
        <h1 className="admin-h1">Sign in</h1>
        <p className="help">Staff only. We&apos;ll email you a one-time link; there are no passwords.</p>
        <Suspense fallback={null}>
          <Form searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/admin/sign-in">["searchParams"] }) {
  // Already signed in? Skip the form.
  if (await getStaff()) redirect("/admin");
  const { error } = await searchParams;
  return <SignInForm error={typeof error === "string" ? error : undefined} />;
}
