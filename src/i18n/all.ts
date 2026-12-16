// Both languages, for the build and the tests. Nothing that runs in the browser may import this.
import { en } from './en.ts';
import { es } from './es.ts';
import { load, type Lang, type Section, type Texts } from './index.ts';

export const DICTIONARIES: Record<Lang, Texts> = { en, es };
load('en', en);
load('es', es);

export const sectionsOf = (lang: Lang, names: readonly Section[]): Partial<Texts> =>
  Object.fromEntries(names.map((name) => [name, DICTIONARIES[lang][name]]));
