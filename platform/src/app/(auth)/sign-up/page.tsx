import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { SignUpForm } from "./sign-up-form";
export default function SignUpPage() {
  return (
    <AuthLayout
      title="Join the community"
      description="Create an account to bring your team to the next tournament."
    >
      <SignUpForm />
      <p>
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
