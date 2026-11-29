import { Text } from "@/components/language-provider";
import { AuthLayout } from "@/components/auth-layout";
import { ResetPasswordForm } from "./reset-password-form";
export default function ResetPasswordPage() {
    return (<AuthLayout title={<Text>{"A fresh start"}</Text>} description={<Text>{"Choose a new password to get back to your team."}</Text>}>
      <ResetPasswordForm />
    </AuthLayout>);
}
