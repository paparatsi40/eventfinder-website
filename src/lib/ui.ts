// Small DOM helpers. Text always goes through textContent.
export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  props: Partial<HTMLElementTagNameMap[K]> = {},
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.textContent = text;
  return Object.assign(n, props);
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/missing-email': 'Enter your email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
  'auth/unauthorized-domain': 'Google sign-in is not available on this site yet. Use your email instead.',
  'auth/network-request-failed': 'No connection. Check your network and try again.',
  'permission-denied': 'You do not have permission to do this.',
  'storage/unauthorized': 'The image could not be uploaded.',
};

/** A message for people. Anything unexpected also goes to the console. */
export function messageFor(error: unknown): string {
  const code = (error as { code?: string }).code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (!code && error instanceof Error && error.name === 'Error') return error.message; // Our own.
  console.error(error);
  return 'Something went wrong. Check your connection and try again.';
}
