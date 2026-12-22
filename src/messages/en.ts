// All text shown to users lives here, so Kinyarwanda (rw.ts) can be added later.
export const en = {
  appName: "Ikibina.com",
  tagline: "Smart savings group management for Rwanda",
  backToWebsite: "Back to website",

  login: {
    pageTitle: "Sign in",
    heading: "Sign in",
    intro: "Use the phone number or email your group gave you.",
    identifierLabel: "Phone number or email",
    identifierHint: "For example 078 123 4567",
    passwordLabel: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    submit: "Sign in",
    submitting: "Signing in…",
    noAccount: "No account? Ask your group's treasurer for an invite link.",
    errors: {
      missing: "Enter your phone number or email, and your password.",
      badIdentifier: "Enter a phone number like 078 123 4567, or an email address.",
      wrong: "The phone number, email or password is wrong.",
      tooMany: (minutes: number) =>
        `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} and try again.`,
      unknown: "Something went wrong. Please try again.",
    },
  },

  invite: {
    pageTitle: "Set your password",
    heading: "Set your password",
    intro: (name: string, group: string) => `Welcome, ${name}. You have been added to ${group}.`,
    passwordLabel: "New password",
    passwordHint: (min: number) => `At least ${min} characters.`,
    confirmLabel: "Type the password again",
    submit: "Save password and sign in",
    submitting: "Saving…",
    states: {
      missing: "This invite link is not valid. Check that you copied all of it.",
      used: "This invite link was already used. Sign in with your password.",
      expired: "This invite link has expired. Ask your group's treasurer for a new one.",
    },
    goToLogin: "Go to sign in",
    errors: {
      tooShort: (min: number) => `The password needs at least ${min} characters.`,
      tooLong: "The password is too long.",
      noMatch: "The two passwords are not the same.",
      unknown: "Something went wrong. Please try again.",
    },
  },

  orgs: {
    pageTitle: "Your groups",
    heading: "Choose a group",
    empty: "You are not in any group yet. Ask your group's treasurer to add you.",
    roles: {
      CHAIRMAN: "Chairman",
      TREASURER: "Treasurer",
      SECRETARY: "Secretary",
      MEMBER: "Member",
    },
  },

  common: {
    loading: "Loading…",
    signOut: "Sign out",
    signedInAs: (name: string) => `Signed in as ${name}`,
    comingSoon: "This page is built in a later step.",
  },

  admin: { heading: "Super admin" },
  orgHome: { heading: (group: string) => `${group}: admin` },
  myHome: { heading: (group: string) => `${group}: my savings` },
} as const;

export type Messages = typeof en;
