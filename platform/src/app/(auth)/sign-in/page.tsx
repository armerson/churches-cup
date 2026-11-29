import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { GoogleSignIn } from "../google-sign-in";
import { SignInForm } from "./sign-in-form";
type Props = {
    searchParams: Promise<{
        error?: string;
    }>;
};
async function SignInFeedback({ searchParams }: Props) {
    const { error } = await searchParams;
    if (error !== "google-sign-in-failed")
        return null;
    return <p role="alert" className="text-sm text-red-600"><Text>{"Google sign-in wasn\u2019t completed. Please try again or sign in with email."}</Text></p>;
}
export default function SignInPage({ searchParams }: Props) {
    return (<AuthLayout title={<Text>{"Welcome back"}</Text>} description={<Text>{"Sign in to your Ambassadors account."}</Text>}>
      <Suspense fallback={null}><SignInFeedback searchParams={searchParams}/></Suspense>
      <GoogleSignIn />
      <SignInForm />
      <Link href="/forgot-password" className="text-sm"><Text>{"Forgot password?"}</Text></Link>
      <p><Text>{"New to Ambassadors?"}</Text>{" "}<Link href="/sign-up"><Text>{"Create an account"}</Text></Link>
      </p>
    </AuthLayout>);
}
