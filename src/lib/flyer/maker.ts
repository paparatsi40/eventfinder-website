// Behavior of src/pages/flyer-maker/index.astro. Nothing is sent or saved anywhere.
import { encode } from 'uqr';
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
  const price = get('price').replace(/[$\s]/g, '');
  const type = get('type');
  return {
    title: get('title'), type: isEventType(type) ? type : 'other',
    start: Number.isFinite(start) ? start : null, end: Number.isFinite(end) ? end : null, timed: from !== '', timezone: 'UTC',
    venue: get('venue'), street: get('street'), city: get('city'), details: get('details'),
    price: /^(free|gratis|0)$/i.test(price) ? 0 : /^\d+([.,]\d{1,2})?$/.test(price) ? Number(price.replace(',', '.')) : null,
    url: null,
  };
}

async function start(): Promise<void> {
  const id = new URLSearchParams(location.search).get('id');
  let event: SiteEvent | null = null;
  if (id !== null) {
    say('Loading the event…');
    try {
      event = isValidId(id) ? await loadEvent(id) : null;
    } catch {
      return void say('We could not load this event. Check your connection and try again.');
    }
    if (!event || !isVisible(event)) return void say('We could not find this event. It may have been removed.');
    if (event.status === 'cancelled') return void say('This event has been cancelled, so it cannot have a flyer.');
  }
  say('Loading the templates…');
  try {
    await loadFonts();
  } catch {
    return void say('The fonts of the templates did not load. Check your connection and reload the page.');
  }
  if (event) el('flyer-intro').textContent = `For “${event.title}”. Pick a template and download it.`;
  details.hidden = event !== null;

  const cells = event ? qrOf(flyerUrl(event.id)) : null;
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
    ...[first, ...ids.filter((t) => t !== first)].map((t) => {
      const small = node('canvas', '', { width: SMALL, height: (SMALL * 5) / 4 });
      small.setAttribute('aria-hidden', 'true');
      thumbs.set(t, small);
      return option('template', t, t === first, small, node('span', templateOf(t).name));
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
        return option('palette', String(i), i === 0, sample, node('span', p.name));
      }),
    );
    el('flyer-backgrounds').replaceChildren(
      ...template.backgrounds.map((b, i) => option('background', b, i === 0, node('span', BACKGROUND_NAMES[b]))),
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
  const extras = () => ({ cells, image: imageNow(), type: latest.type });

  // ---------- drawing
  let frame = 0;
  let later: ReturnType<typeof setTimeout>;
  function drawNow() {
    const content = contentNow();
    render(canvas, choiceNow(), content, extras(), Math.min(PREVIEW, FORMATS[formatNow()].width));
    canvas.setAttribute('aria-label', `Flyer: ${[content.title, content.shortDate, content.time, content.venue, content.address, content.badge].filter(Boolean).join(', ')}`);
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
      el('picture-message').textContent = 'This image cannot be read. Use a JPG, PNG or WebP file.';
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
    el('flyer-download').textContent = formatNow() === 'letter' ? 'Download PDF' : 'Download PNG';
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
    say('Preparing the file…');
    try {
      await action(await makeFile());
    } catch (error) {
      console.error(error);
      say(error instanceof Error && error.name === 'Error' ? error.message : 'The flyer could not be saved. Try again.');
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  const save = (file: File) => {
    download(file);
    say(`Saved as ${file.name}.`);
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
      el('picture-message').textContent = 'We could not use the picture of the event here yet. Choose the file to add it.';
    }
    draw();
  }

  // Set only for local tests; Vite drops it from the real build.
  if (import.meta.env.PUBLIC_USE_EMULATORS === '1') {
    Object.assign(window, { flyerTest: { render, TEMPLATES, FORMATS, contentOf, qrOf, flyerUrl, fileOf } });
  }
}

export const setUpFlyerMaker = (): void => void start();
