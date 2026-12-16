// Behavior of src/views/Flyer.astro. Nothing is sent or saved anywhere.
import { encode } from 'uqr';
import { pageLang, t, type Key } from '../../i18n/index.ts';
import { isEventType } from '../event-types.ts';
import { isValidId, isVisible, slugify, type SiteEvent } from '../events.ts';
import { loadEvent } from '../live.ts';
import { findPicture } from '../pictures.ts';
import { el, node } from '../ui.ts';
import { BACKGROUND_NAMES, type Background } from './backgrounds.ts';
import { contentOf, factsOf, flyerUrl, SUGGESTIONS, type Facts, type Language } from './content.ts';
import { download, fileOf } from './export.ts';
import { loadFonts } from './layout.ts';
import { FIRST, FORMATS, render, TEMPLATES, type Choice, type Format, type Template, type TemplateId } from './templates.ts';

/** The preview of a page to print is smaller than its file; both have the same layout. */
const PREVIEW = 1080;
const SMALL = 216;

/** Templates, colors and the rest have their names in English in the code. */
const nameOf = (name: string) => t(`names.${name}` as Key);

const templateOf = (id: TemplateId): Template => TEMPLATES[id];
const form = el<HTMLFormElement>('flyer');
const details = el<HTMLFormElement>('flyer-details');
const canvas = el<HTMLCanvasElement>('flyer-canvas');
const say = (text: string) => (el('flyer-status').textContent = text);

export const qrOf = (url: string): boolean[][] => encode(url, { ecc: 'M', border: 0 }).data;

/** What was typed in the form of a flyer without an event. */
function typedFacts(): Facts {
  const get = (name: string) => (details.elements.namedItem(name) as HTMLInputElement).value.trim();
  const [date, from, to] = [get('date'), get('start'), get('end')];
  const at = (time: string) => Date.parse(`${date}T${time || '00:00'}Z`);
  const start = date ? at(from) : null;
  const end = start !== null && from && to ? at(to) + (to <= from ? 86_400_000 : 0) : null;
  const written = get('price');
  const price = written.replace(/[$\s]/g, '');
  const number = /^\d+([.,]\d{1,2})?$/.test(price) ? Number(price.replace(',', '.')) : null;
  const type = get('type');
  return {
    title: get('title'), type: isEventType(type) ? type : 'other',
    start: Number.isFinite(start) ? start : null, end: Number.isFinite(end) ? end : null, timed: from !== '', timezone: 'UTC',
    venue: get('venue'), street: get('street'), city: get('city'), details: get('details'),
    price: /^(free|gratis|0)$/i.test(price) ? 0 : number,
    priceText: number === null && !/^(free|gratis)?$/i.test(price) ? written : '',
  };
}

async function start(): Promise<void> {
  const id = new URLSearchParams(location.search).get('id');
  let event: SiteEvent | null = null;
  if (id !== null) {
    say(t('flyer.loadingEvent'));
    try {
      event = isValidId(id) ? await loadEvent(id) : null;
    } catch {
      return void say(t('site.notLoaded'));
    }
    if (!event || !isVisible(event)) return void say(t('site.notFound'));
    if (event.status === 'cancelled') return void say(t('flyer.cancelled'));
  }
  say(t('flyer.loadingTemplates'));
  try {
    await loadFonts();
  } catch {
    return void say(t('flyer.noFonts'));
  }
  if (event) el('flyer-intro').textContent = t('flyer.forEvent', { title: event.title });
  details.hidden = event !== null;

  /** The code opens the page of the event in the language of the flyer. */
  const codes = event && { en: qrOf(flyerUrl(event.id, 'en')), es: qrOf(flyerUrl(event.id, 'es')) };
  const ownPicture = event?.imageUrl ?? null;
  let eventImage: ImageBitmap | null = null;
  let uploaded: ImageBitmap | null = null;
  let latest: Facts = event ? factsOf(event) : typedFacts();

  // ---------- the choices
  const chosen = (name: string) => new FormData(form).get(name);
  const option = (name: string, value: string, checked: boolean, ...content: Node[]) => {
    const label = node('label', '', { className: 'option' });
    label.append(node('input', '', { type: 'radio', name, value, checked }), ...content);
    return label;
  };
  const thumbs = new Map<TemplateId, HTMLCanvasElement>();
  const first = FIRST[latest.type];
  const ids = Object.keys(TEMPLATES) as TemplateId[];
  el('flyer-templates').append(
    ...[first, ...ids.filter((id) => id !== first)].map((id) => {
      const small = node('canvas', '', { width: SMALL, height: (SMALL * 5) / 4 });
      small.setAttribute('aria-hidden', 'true');
      thumbs.set(id, small);
      return option('template', id, id === first, small, node('span', nameOf(templateOf(id).name)));
    }),
  );
  const templateNow = () => chosen('template') as TemplateId;
  const languageNow = () => chosen('language') as Language;
  const formatNow = () => chosen('format') as Format;

  function showColors() {
    const template = templateOf(templateNow());
    el('flyer-colors').replaceChildren(
      ...template.palettes.map((p, i) => {
        const sample = node('span', '', { className: 'sample' });
        sample.append(...[p.back, p.accent, p.ink].map((color) => {
          const part = node('i');
          part.style.background = color;
          return part;
        }));
        return option('palette', String(i), i === 0, sample, node('span', nameOf(p.name)));
      }),
    );
    el('flyer-backgrounds').replaceChildren(
      ...template.backgrounds.map((b, i) => option('background', b, i === 0, node('span', nameOf(BACKGROUND_NAMES[b])))),
    );
    el('flyer-picture').hidden = !template.photo;
  }

  function showSuggestions() {
    const badge = el<HTMLInputElement>('flyer-badge');
    el('flyer-suggestions').replaceChildren(
      ...SUGGESTIONS[languageNow()].map((words) => {
        const button = node('button', words, { type: 'button', className: 'chip' });
        button.addEventListener('click', () => {
          badge.value = badge.value === words ? '' : words;
          draw();
        });
        return button;
      }),
    );
  }

  const imageNow = (): ImageBitmap | null => {
    const picture = chosen('picture');
    return picture === 'event' ? eventImage : picture === 'upload' ? uploaded : null;
  };
  const contentNow = () => contentOf(latest, languageNow(), String(chosen('badge') ?? ''), Date.now());
  const choiceNow = (): Choice => ({
    template: templateNow(), palette: Number(chosen('palette')), background: chosen('background') as Background, format: formatNow(),
  });
  const extras = () => ({ cells: codes && codes[languageNow()], image: imageNow(), type: latest.type });

  // ---------- drawing
  let frame = 0;
  let later: ReturnType<typeof setTimeout>;
  function drawNow() {
    const content = contentNow();
    render(canvas, choiceNow(), content, extras(), Math.min(PREVIEW, FORMATS[formatNow()].width));
    canvas.setAttribute('aria-label', t('flyer.label', {
      facts: [content.title, content.shortDate, content.time, content.venue, content.address, content.badge].filter(Boolean).join(', '),
    }));
  }
  function draw() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(drawNow);
    clearTimeout(later);
    later = setTimeout(() => {
      const content = contentNow();
      for (const [template, small] of thumbs) {
        render(small, { template, palette: 0, background: templateOf(template).backgrounds[0], format: 'portrait' }, content, extras(), SMALL);
      }
    }, 120);
  }

  // ---------- changes
  form.addEventListener('submit', (e) => e.preventDefault());
  details.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const name = (e.target as HTMLInputElement).name;
    if (name === 'template') showColors();
    if (name === 'language') showSuggestions();
    if (name === 'format') showFormat();
    draw();
  });
  details.addEventListener('input', () => {
    latest = typedFacts();
    draw();
  });
  const upload = el<HTMLInputElement>('flyer-upload');
  const select = (picture: string) => (form.querySelector<HTMLInputElement>(`[name=picture][value=${picture}]`)!.checked = true);
  upload.addEventListener('change', async () => {
    const file = upload.files?.[0];
    if (!file) return;
    el('picture-message').textContent = '';
    try {
      uploaded = await createImageBitmap(file);
      select('upload');
      draw();
    } catch {
      el('picture-message').textContent = t('flyer.badImage');
    }
  });

  // ---------- the file
  const buttons = [...form.querySelectorAll<HTMLButtonElement>('.get button')];
  const shares = (() => {
    try {
      return navigator.canShare?.({ files: [new File(['x'], 'flyer.png', { type: 'image/png' })] }) ?? false;
    } catch {
      return false;
    }
  })();
  function showFormat() {
    el('flyer-download').textContent = t(formatNow() === 'letter' ? 'flyer.pdf' : 'flyer.png');
    el('flyer-share').hidden = !shares;
  }
  async function makeFile(): Promise<File> {
    const full = document.createElement('canvas');
    const format = formatNow();
    render(full, choiceNow(), contentNow(), extras());
    const { title } = contentNow();
    const file = await fileOf(full, `${slugify(title)}-${format}`, title, format === 'letter');
    full.width = full.height = 0; // Phones are short of memory for canvases.
    return file;
  }
  async function run(action: (file: File) => Promise<void> | void) {
    buttons.forEach((b) => (b.disabled = true));
    say(t('flyer.preparing'));
    try {
      await action(await makeFile());
    } catch (error) {
      console.error(error);
      say(error instanceof Error && error.name === 'Error' ? error.message : t('flyer.notSaved'));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  const save = (file: File) => {
    download(file);
    say(t('flyer.saved', { name: file.name }));
  };
  el('flyer-download').addEventListener('click', () => void run(save));
  el('flyer-share').addEventListener('click', () =>
    void run(async (file) => {
      if (!navigator.canShare({ files: [file] })) return save(file);
      try {
        await navigator.share({ files: [file], title: contentNow().title });
        say('');
      } catch (error) {
        if ((error as Error).name === 'AbortError') return void say(''); // The person changed their mind.
        save(file);
      }
    }),
  );

  // ---------- ready
  form.querySelector<HTMLInputElement>(`[name=language][value=${pageLang()}]`)!.checked = true;
  showColors();
  showSuggestions();
  showFormat();
  el('event-picture').hidden = !ownPicture;
  say('');
  el('flyer-app').hidden = false;
  el('flyer-page').classList.add('ready');
  drawNow();
  draw();
  if (ownPicture) {
    eventImage = await findPicture(ownPicture);
    if (eventImage) {
      if (!uploaded) select('event');
    } else {
      el('event-picture').hidden = true;
      el('picture-message').textContent = t('flyer.noPicture');
    }
    draw();
  }

  // Set only for local tests; Vite drops it from the real build.
  if (import.meta.env.PUBLIC_USE_EMULATORS === '1') {
    Object.assign(window, { flyerTest: { render, TEMPLATES, FORMATS, contentOf, qrOf, flyerUrl, fileOf } });
  }
}

export const setUpFlyerMaker = (): void => void start();
