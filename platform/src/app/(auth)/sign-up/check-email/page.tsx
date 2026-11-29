import { Text } from "@/components/language-provider";
import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { Icon } from "@/components/icons";
export default function CheckEmailPage() {
    return (<AuthLayout title={<Text>{"Check your inbox"}</Text>} description={<Text>{"We\u2019ve sent you a confirmation link. Open it to finish creating your account."}</Text>}>
      <div className="notice flex gap-3">
        <Icon name="check"/>
        <span><Text>{"Can\u2019t find it? Check your spam or junk folder."}</Text></span>
      </div>
      <Link href="/sign-in" className="button"><Text>{"Back to sign in"}</Text></Link>
    </AuthLayout>);
}
