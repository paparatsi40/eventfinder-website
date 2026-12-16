// The texts of the website. en.ts and es.ts hold them all; tests/i18n.test.ts compares them.
// The build knows both languages (all.ts); a page carries only the sections it needs, in its
// own language: src/layouts/Base.astro writes them in the element #texts.
import type { en } from './en.ts';

export type Lang = 'en' | 'es';
export const LANGS: readonly Lang[] = ['en', 'es'];

export type Texts = typeof en;
export type Section = keyof Texts;
export type Key = { [S in Section]: `${S}.${keyof Texts[S] & string}` }[Section];
export type Vars = Record<string, string | number>;

const loaded: Partial<Record<Lang, Partial<Texts>>> = {};
export const load = (lang: Lang, texts: Partial<Texts>): void => void (loaded[lang] = texts);

/** The language of the page. English outside a browser. */
export const pageLang = (): Lang => (globalThis.document?.documentElement.lang === 'es' ? 'es' : 'en');

/** A text of the dictionary, with its {names} filled in. */
export function t(key: Key, vars: Vars = {}, lang: Lang = pageLang()): string {
  if (!loaded[lang]) load(lang, JSON.parse(document.getElementById('texts')!.textContent!));
  const dot = key.indexOf('.');
  const text = (loaded[lang] as Record<string, Record<string, string>>)[key.slice(0, dot)]?.[key.slice(dot + 1)];
  if (text === undefined) throw new Error(`No text ${key} in ${lang}`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name]));
}

/** "1 event", "3 events" */
export const countText = (n: number, lang?: Lang): string => t(n === 1 ? 'site.oneEvent' : 'site.events', { n }, lang);

/** For the pages: the language is said once. */
export const textsOf = (lang: Lang) => (key: Key, vars?: Vars) => t(key, vars, lang);

/** The address of a page in a language: "/terms" and "/es/terms". */
export const localPath = (path: string, lang: Lang = pageLang()): string => (lang === 'es' ? `/es${path}` : path);
