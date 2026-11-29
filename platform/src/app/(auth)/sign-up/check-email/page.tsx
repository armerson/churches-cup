import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { Icon } from "@/components/icons";
export default function CheckEmailPage() {
  return (
    <AuthLayout
      title="Check your inbox"
      description="We’ve sent you a confirmation link. Open it to finish creating your account."
    >
      <div className="notice flex gap-3">
        <Icon name="check" />
        <span>Can’t find it? Check your spam or junk folder.</span>
      </div>
      <Link href="/sign-in" className="button">
        Back to sign in
      </Link>
    </AuthLayout>
  );
}
