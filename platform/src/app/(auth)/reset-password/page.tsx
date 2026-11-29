import { AuthLayout } from "@/components/auth-layout";
import { ResetPasswordForm } from "./reset-password-form";
export default function ResetPasswordPage() {
  return (
    <AuthLayout
      title="A fresh start"
      description="Choose a new password to get back to your team."
    >
      <ResetPasswordForm />
    </AuthLayout>
  );
}
