import { Text } from "@/components/language-provider";
import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { ForgotPasswordForm } from "./forgot-password-form";
export default function ForgotPasswordPage() {
    return (<AuthLayout title={<Text>{"Reset your password"}</Text>} description={<Text>{"Enter the email address you used to create your account."}</Text>}>
      <ForgotPasswordForm />
      <Link href="/sign-in" className="text-sm"><Text>{"Back to sign in"}</Text></Link>
    </AuthLayout>);
}
