import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { safeNextPath, withNext } from "@/lib/safe-next";
import { GoogleSignIn } from "../google-sign-in";
import { SignUpForm } from "./sign-up-form";
type Props = {
    searchParams: Promise<{
        next?: string;
    }>;
};
function SignUpBody({ next }: { next: string | null }) {
    return (<>
      <GoogleSignIn next={next}/>
      <SignUpForm next={next}/>
      <p><Text>{"Already have an account?"}</Text>{" "}<Link href={withNext("/sign-in", next)}><Text>{"Sign in"}</Text></Link>
      </p>
    </>);
}
async function SignUpContent({ searchParams }: Props) {
    const { next } = await searchParams;
    return <SignUpBody next={safeNextPath(next)}/>;
}
export default function SignUpPage({ searchParams }: Props) {
    return (<AuthLayout title={<Text>{"Join the community"}</Text>} description={<Text>{"Create an account to bring your team to the next tournament."}</Text>}>
      <Suspense fallback={<SignUpBody next={null}/>}><SignUpContent searchParams={searchParams}/></Suspense>
    </AuthLayout>);
}
