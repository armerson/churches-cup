import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { SignInForm } from "./sign-in-form";
export default function SignInPage() {
  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to your Ambassadors account."
    >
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
