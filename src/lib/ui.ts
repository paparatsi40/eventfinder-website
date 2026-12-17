// Small DOM helpers. Text always goes through textContent.
import { t, type Key } from '../i18n/index.ts';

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

const MESSAGES: Record<string, Key> = {
  'auth/invalid-credential': 'account.wrongPassword',
  'auth/wrong-password': 'account.wrongPassword',
  'auth/user-not-found': 'account.wrongPassword',
  'auth/invalid-email': 'account.invalidEmail',
  'auth/missing-email': 'account.missingEmail',
  'auth/missing-password': 'account.missingPassword',
  'auth/email-already-in-use': 'account.emailInUse',
  'auth/weak-password': 'account.weakPassword',
  'auth/too-many-requests': 'account.tooManyRequests',
  'auth/user-mismatch': 'account.otherAccount',
  'auth/popup-blocked': 'account.popupBlocked',
  'auth/unauthorized-domain': 'account.unauthorizedDomain',
  'auth/network-request-failed': 'account.noNetwork',
  'permission-denied': 'account.noPermission',
  'storage/unauthorized': 'account.noUpload',
};

/** A message for people. Anything unexpected also goes to the console. */
export function messageFor(error: unknown): string {
  const code = (error as { code?: string }).code;
  if (code && MESSAGES[code]) return t(MESSAGES[code]);
  if (!code && error instanceof Error && error.name === 'Error') return error.message; // Our own.
  console.error(error);
  return t('account.unexpected');
}
