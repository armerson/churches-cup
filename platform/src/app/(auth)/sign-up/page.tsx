import { Text } from "@/components/language-provider";
import Link from "next/link";
import { AuthLayout } from "@/components/auth-layout";
import { GoogleSignIn } from "../google-sign-in";
import { SignUpForm } from "./sign-up-form";
export default function SignUpPage() {
    return (<AuthLayout title={<Text>{"Join the community"}</Text>} description={<Text>{"Create an account to bring your team to the next tournament."}</Text>}>
      <GoogleSignIn />
      <SignUpForm />
      <p><Text>{"Already have an account?"}</Text>{" "}<Link href="/sign-in"><Text>{"Sign in"}</Text></Link>
      </p>
    </AuthLayout>);
}
