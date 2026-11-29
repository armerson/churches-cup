import Link from "next/link";
import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { GoogleSignIn } from "../google-sign-in";
import { SignInForm } from "./sign-in-form";
type Props = { searchParams: Promise<{ error?: string }> };

async function SignInFeedback({ searchParams }: Props) {
  const { error } = await searchParams;
  if (error !== "google-sign-in-failed") return null;
  return <p role="alert" className="text-sm text-red-600">Google sign-in wasn’t completed. Please try again or sign in with email.</p>;
}

export default function SignInPage({ searchParams }: Props) {
  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to your Ambassadors account."
    >
      <Suspense fallback={null}><SignInFeedback searchParams={searchParams} /></Suspense>
      <GoogleSignIn />
      <SignInForm />
      <Link href="/forgot-password" className="text-sm">
        Forgot password?
      </Link>
      <p>
        New to Ambassadors? <Link href="/sign-up">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
