// Behavior of src/components/AuthGate.astro.
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { pageLang, t } from '../i18n/index.ts';
import { auth } from './backend.ts';
import { countAdmin } from './count.ts';
import { el, messageFor } from './ui.ts';

/** The person closed the window of Google. */
export const DISMISSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];

/** Shows the sign-in form until there is a user, then runs the page once. */
export function withUser(run: (user: User) => void | Promise<void>): void {
  const say = (text: string) => {
    el('auth-message').textContent = text;
    el('auth-message').hidden = !text;
  };
  const attempt = async (action: () => Promise<unknown>) => {
    const buttons = el('auth-gate').querySelectorAll('button');
    say('');
    buttons.forEach((b) => (b.disabled = true));
    try {
      await action();
    } catch (error) {
      if (!DISMISSED.includes((error as { code?: string }).code ?? '')) say(messageFor(error));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };

  auth.languageCode = pageLang(); // For the Google window and the email to change the password.
  el('auth-google').addEventListener('click', () => attempt(() => signInWithPopup(auth, new GoogleAuthProvider())));
  el('auth-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const action = (event.submitter as HTMLButtonElement | null)?.value;
    const email = el<HTMLInputElement>('auth-email').value.trim();
    const password = el<HTMLInputElement>('auth-password').value;
    void attempt(async () => {
      if (action === 'reset') {
        await sendPasswordResetEmail(auth, email);
        say(t('account.resetSent'));
      } else if (action === 'up') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    });
  });
  el('auth-out').addEventListener('click', () => void signOut(auth));

  let current: string | null = null;
  onAuthStateChanged(auth, (user) => {
    // Another account or none: start again so nothing of the previous one stays on screen.
    if (current && user?.uid !== current) return location.reload();
    el('auth-wait').hidden = true;
    if (!user) countAdmin(false); // Signed out: this browser counts again.
    el('auth-gate').hidden = user !== null;
    el('auth-app').hidden = user === null;
    if (!user || current) return;
    current = user.uid;
    el('auth-who').textContent = user.email ?? user.displayName ?? t('account.yourAccount');
    void run(user);
  });
}
