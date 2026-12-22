import { en } from "@/messages/en";
import { signOut } from "@/server/login";
import styles from "./SignOutButton.module.css";

/** A real form, so signing out works even before JavaScript loads. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <button type="submit" className={styles.button}>
        {en.common.signOut}
      </button>
    </form>
  );
}
