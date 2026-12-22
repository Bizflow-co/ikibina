import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { en } from "@/messages/en";
import { getSessionUser, landingPathFor } from "@/server/access";
import styles from "../auth.module.css";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: en.login.pageTitle };

// Someone already signed in goes straight to their page.
async function RedirectIfSignedIn() {
  const user = await getSessionUser();
  if (user) redirect(await landingPathFor(user));
  return null;
}

export default function LoginPage() {
  return (
    <div className={styles.card}>
      <div className={styles.cardBody}>
        <h1 className={styles.heading}>{en.login.heading}</h1>
        <p className={styles.intro}>{en.login.intro}</p>
        <LoginForm />
      </div>
      <p className={styles.cardFoot}>{en.login.noAccount}</p>
      {/* Reading the session happens per request, so it sits inside Suspense.
          The rest of the page is ready at once. */}
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
    </div>
  );
}
