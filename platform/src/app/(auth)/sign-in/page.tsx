import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { safeNextPath, withNext } from "@/lib/safe-next";
import { GoogleSignIn } from "../google-sign-in";
import { SignInForm } from "./sign-in-form";
type Props = {
    searchParams: Promise<{
        error?: string;
        next?: string;
    }>;
};
function SignInBody({ next }: { next: string | null }) {
    return (<>
      <GoogleSignIn next={next}/>
      <SignInForm next={next}/>
      <Link href="/forgot-password" className="text-sm"><Text>{"Forgot password?"}</Text></Link>
      <p><Text>{"New to Ambassadors?"}</Text>{" "}<Link href={withNext("/sign-up", next)}><Text>{"Create an account"}</Text></Link>
      </p>
    </>);
}
// ?next= (validated by safeNextPath) returns someone to where they were
// headed — e.g. the team invite link they followed while signed out.
async function SignInContent({ searchParams }: Props) {
    const { error, next } = await searchParams;
    return (<>
      {error === "google-sign-in-failed" && <p role="alert" className="text-sm text-red-600"><Text>{"Google sign-in wasn’t completed. Please try again or sign in with email."}</Text></p>}
      <SignInBody next={safeNextPath(next)}/>
    </>);
}
export default function SignInPage({ searchParams }: Props) {
    return (<AuthLayout title={<Text>{"Welcome back"}</Text>} description={<Text>{"Sign in to your Ambassadors account."}</Text>}>
      <Suspense fallback={<SignInBody next={null}/>}><SignInContent searchParams={searchParams}/></Suspense>
    </AuthLayout>);
}
