import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { ForgotPasswordForm } from "./forgot-password-form";
export default function ForgotPasswordPage() {
  return (
    <AuthLayout
      title="Reset your password"
      description="Enter the email address you used to create your account."
    >
      <ForgotPasswordForm />
      <Link href="/sign-in" className="text-sm">
        Back to sign in
      </Link>
    </AuthLayout>
  );
}
