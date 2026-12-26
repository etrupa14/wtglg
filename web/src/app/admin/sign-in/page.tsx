import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth/session";
import "@/styles/forms.css";
import { SignInForm } from "./SignInForm";
import { Wordmark } from "@/components/brand/Wordmark";

export default function SignInPage({ searchParams }: PageProps<"/admin/sign-in">) {
  return (
    <div className="fm-auth">
      <div className="fm-auth-card">
        <header className="fm-auth-head">
          <p className="wordmark"><Wordmark plain /> <span>staff</span></p>
          <h1 className="fm-auth-title">Sign in</h1>
          <p className="help">Staff only. We&apos;ll email you a one-time link, so there are no passwords.</p>
        </header>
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
