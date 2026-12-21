// Behavior of src/views/Flyer.astro. Nothing is sent anywhere: the draft stays in this browser (draft.ts).
import { encode } from 'uqr';
import { localPath, pageLang, t, type Key } from '../../i18n/index.ts';
import { isEventType } from '../event-types.ts';
import { isValidId, isVisible, slugify, type SiteEvent } from '../events.ts';
import { loadEvent } from '../live.ts';
import { findPicture } from '../pictures.ts';
import { el, node } from '../ui.ts';
import { BACKGROUND_NAMES, type Background } from './backgrounds.ts';
import { contentOf, factsOf, flyerUrl, SUGGESTIONS, type Facts, type Language } from './content.ts';
import { dropDraft, findPhoto, keepImage, keepPhoto, readDraft, writeDraft, type Draft } from './draft.ts';
import { count } from '../count.ts';
import { blobOf, download, fileOf } from './export.ts';
import { FITS, MAX_ZOOM, moved, zoomed, type Fit, type Framing } from './framing.ts';
import { loadFonts, WIDTH } from './layout.ts';
import { FIRST, FORMATS, paletteFor, render, TEMPLATES, type Choice, type Format, type Result, type Template, type TemplateId } from './templates.ts';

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

/** Puts saved values back. A value that is not there any more is left out. */
function fillIn(where: HTMLFormElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const field = where.elements.namedItem(name);
    if (field instanceof RadioNodeList) {
      for (const option of field) if (option instanceof HTMLInputElement && option.value === value) option.checked = true;
    } else if (field instanceof HTMLSelectElement) {
      if ([...field.options].some((o) => o.value === value)) field.value = value;
    } else if (field instanceof HTMLInputElement && field.type !== 'file') field.value = value;
  }
}
const textsIn = (where: HTMLFormElement): Record<string, string> =>
  Object.fromEntries([...new FormData(where)].filter((x): x is [string, string] => typeof x[1] === 'string'));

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

/** Asks whether to go on with the draft. */
function askToContinue(): Promise<boolean> {
  el('flyer-draft').hidden = false;
  return new Promise((resolve) => {
    const answer = (yes: boolean) => () => {
      el('flyer-draft').hidden = true;
      resolve(yes);
    };
    el('draft-continue').addEventListener('click', answer(true));
    el('draft-new').addEventListener('click', answer(false));
  });
}

async function start(): Promise<void> {
  const asked = new URLSearchParams(location.search);
  const id = asked.get('id');
  el('publish-note').hidden = el('flyer-publish').hidden = id !== null;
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
  let draft: Draft | null = readDraft(id);
  // Who comes from the event just posted, or from its form, wants that flyer.
  if (draft && !asked.has('draft')) {
    say('');
    if (!(await askToContinue())) {
      draft = null;
      await dropDraft(id);
    }
  }

  /** The code opens the page of the event in the language of the flyer. */
  const codes = event && { en: qrOf(flyerUrl(event.id, 'en')), es: qrOf(flyerUrl(event.id, 'es')) };
  const ownPicture = draft?.isPicture ? null : (event?.imageUrl ?? null);
  let eventImage: ImageBitmap | null = null;
  let uploaded: ImageBitmap | null = null;
  const framing: Record<'event' | 'upload', Framing | null> = { event: null, upload: null, ...draft?.framing };
  const fits: Record<string, string> = { ...draft?.fits };
  const fitOf = (id: TemplateId): Fit | undefined => FITS.find((f) => f === fits[id]) ?? templateOf(id).photo?.fit;
  if (draft) fillIn(details, draft.details);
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
    // The same colors as the flyer that its page shows.
    const start = event && templateNow() === first ? paletteFor(event.id, first) : 0;
    el('flyer-colors').replaceChildren(
      ...template.palettes.map((p, i) => {
        const sample = node('span', '', { className: 'sample' });
        sample.append(...[p.back, p.accent, p.ink].map((color) => {
          const part = node('i');
          part.style.background = color;
          return part;
        }));
        return option('palette', String(i), i === start, sample, node('span', nameOf(p.name)));
      }),
    );
    el('flyer-backgrounds').replaceChildren(
      ...template.backgrounds.map((b, i) => option('background', b, i === 0, node('span', nameOf(BACKGROUND_NAMES[b])))),
    );
    el('flyer-picture').hidden = !template.photo;
    const fit = fitOf(templateNow());
    if (fit) form.querySelector<HTMLInputElement>(`[name=fit][value=${fit}]`)!.checked = true;
  }

  function showSuggestions() {
    const badge = el<HTMLInputElement>('flyer-badge');
    el('flyer-suggestions').replaceChildren(
      ...SUGGESTIONS[languageNow()].map((words) => {
        const button = node('button', words, { type: 'button', className: 'chip' });
        button.addEventListener('click', () => {
          badge.value = badge.value === words ? '' : words;
          changed();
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
  /** The framing goes with the picture: another one starts with the automatic one. */
  const pictureNow = () => (chosen('picture') === 'upload' ? 'upload' : 'event');
  const extras = (template: TemplateId) => ({
    cells: codes && codes[languageNow()], image: imageNow(), framing: framing[pictureNow()], fit: fitOf(template), type: latest.type,
  });

  // ---------- the draft
  /** Grows with each change. The browser asks before leaving while the last one is not in a file. */
  let version = 0;
  let inFile = 0;
  let saving: ReturnType<typeof setTimeout>;
  const saveDraft = () => {
    clearTimeout(saving);
    writeDraft(id, { details: event ? {} : textsIn(details), choices: textsIn(form), framing, fits, photo: uploaded !== null, isPicture: draft?.isPicture });
  };
  function changed() {
    version++;
    draw();
    clearTimeout(saving);
    saving = setTimeout(saveDraft, 250);
  }
  addEventListener('pagehide', () => {
    if (version > 0) saveDraft();
  });
  addEventListener('beforeunload', (e) => {
    if (version !== inFile) e.preventDefault();
  });

  // ---------- drawing
  let frame = 0;
  let later: ReturnType<typeof setTimeout>;
  let photo: Result['photo'];
  function drawNow() {
    const content = contentNow();
    ({ photo } = render(canvas, choiceNow(), content, extras(templateNow()), Math.min(PREVIEW, FORMATS[formatNow()].width)));
    showFrame();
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
        render(small, { template, palette: 0, background: templateOf(template).backgrounds[0], format: 'portrait' }, content, extras(template), SMALL);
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
    if (name === 'fit') fits[templateNow()] = String(chosen('fit'));
    if (name === 'zoom') zoomTo(Number((e.target as HTMLInputElement).value));
    changed();
  });
  details.addEventListener('input', () => {
    latest = typedFacts();
    changed();
  });
  const upload = el<HTMLInputElement>('flyer-upload');
  const select = (picture: string) => (form.querySelector<HTMLInputElement>(`[name=picture][value=${picture}]`)!.checked = true);
  upload.addEventListener('change', async () => {
    const file = upload.files?.[0];
    if (!file) return;
    el('picture-message').textContent = '';
    try {
      uploaded = await createImageBitmap(file);
      framing.upload = null;
      select('upload');
      changed();
      void keepPhoto(id, file);
    } catch {
      el('picture-message').textContent = t('flyer.badImage');
    }
  });

  // ---------- the part of the picture that is seen
  const frameBox = el('flyer-frame');
  const zoomInput = el<HTMLInputElement>('flyer-zoom');
  /** Over the place of the picture on the canvas, to move it with a finger, the mouse or the keys. */
  function showFrame() {
    el('flyer-fit').hidden = !photo;
    // With the whole picture in sight there is nothing to move.
    const fixed = !photo || fitOf(templateNow()) === 'fit';
    el('flyer-framing').hidden = frameBox.hidden = fixed;
    if (!photo || fixed) return;
    const unit = canvas.clientWidth / WIDTH;
    const [left, top] = [canvas.offsetLeft + canvas.clientLeft, canvas.offsetTop + canvas.clientTop];
    Object.assign(frameBox.style, {
      left: `${left + photo.x * unit}px`, top: `${top + photo.y * unit}px`, width: `${photo.width * unit}px`, height: `${photo.height * unit}px`,
    });
    const own = framing[pictureNow()];
    zoomInput.value = String(own?.zoom ?? 1);
    zoomInput.setAttribute('aria-valuetext', `${Math.round((own?.zoom ?? 1) * 100)} %`);
    el<HTMLButtonElement>('flyer-auto').disabled = !own;
  }
  new ResizeObserver(showFrame).observe(canvas);
  const framingNow = (): Framing => framing[pictureNow()] ?? templateOf(templateNow()).photo!.framing;
  const zoomTo = (zoom: number) => {
    const image = imageNow();
    if (image && photo) framing[pictureNow()] = zoomed(image, photo, framingNow(), zoom);
  };
  const moveBy = (right: number, down: number) => {
    const image = imageNow();
    if (image && photo) framing[pictureNow()] = moved(image, photo, framingNow(), right, down);
  };
  el('flyer-auto').addEventListener('click', () => {
    framing[pictureNow()] = null;
    changed();
  });
  const fingers = new Map<number, { x: number; y: number }>();
  /** Between two fingers, or the only one; "apart" is the distance between them. */
  const hand = () => {
    const [a, b = a] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  frameBox.addEventListener('pointerdown', (e) => {
    if (fingers.size > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    frameBox.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  frameBox.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const before = hand();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = hand();
    if (before.apart > 0 && now.apart > 0) zoomTo(framingNow().zoom * (now.apart / before.apart));
    const unit = canvas.clientWidth / WIDTH;
    moveBy((now.x - before.x) / unit, (now.y - before.y) / unit);
    changed();
  });
  for (const end of ['pointerup', 'pointercancel'] as const) frameBox.addEventListener(end, (e) => fingers.delete(e.pointerId));
  frameBox.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 40 : 10;
    const keys: Record<string, () => void> = {
      // The picture goes where the arrow points, as with the hand.
      ArrowLeft: () => moveBy(-step, 0), ArrowRight: () => moveBy(step, 0), ArrowUp: () => moveBy(0, -step), ArrowDown: () => moveBy(0, step),
      '+': () => zoomTo(framingNow().zoom + 0.1), '=': () => zoomTo(framingNow().zoom + 0.1), '-': () => zoomTo(framingNow().zoom - 0.1),
    };
    if (!keys[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    keys[e.key]();
    changed();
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
    render(full, choiceNow(), contentNow(), extras(templateNow()));
    const { title } = contentNow();
    const file = await fileOf(full, `${slugify(title)}-${format}`, title, format === 'letter');
    full.width = full.height = 0; // Phones are short of memory for canvases.
    return file;
  }
  // ---------- from the flyer to the event
  /** Leaves the flyer and its facts in this browser, for the form. Nothing is uploaded until the person posts the event there. */
  async function publish() {
    if (!latest.title) {
      say(t('flyer.needsTitle'));
      return (details.elements.namedItem('title') as HTMLInputElement).focus();
    }
    buttons.forEach((b) => (b.disabled = true));
    say(t('flyer.preparing'));
    try {
      const full = document.createElement('canvas');
      render(full, { ...choiceNow(), format: 'portrait' }, contentNow(), extras(templateNow()));
      await keepImage(await blobOf(full, 'image/jpeg', 0.95));
      full.width = full.height = 0;
      saveDraft();
      if (!readDraft(null)) throw new Error('The draft was not kept');
      const before = inFile;
      inFile = version; // It is safe in the draft: the browser does not ask.
      addEventListener('pageshow', () => (inFile = before), { once: true });
      say('');
      location.assign(localPath('/post-your-event/?from=flyer'));
    } catch (error) {
      console.error(error);
      say(t('flyer.notKept'));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  el('flyer-publish').addEventListener('click', () => void publish());
  el('publish-link').addEventListener('click', (e) => {
    e.preventDefault();
    void publish();
  });

  let delivered = true;
  async function run(action: (file: File) => Promise<void> | void) {
    const at = version;
    buttons.forEach((b) => (b.disabled = true));
    say(t('flyer.preparing'));
    delivered = true;
    try {
      await action(await makeFile());
      if (delivered) inFile = at;
    } catch (error) {
      console.error(error);
      say(error instanceof Error && error.name === 'Error' ? error.message : t('flyer.notSaved'));
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  const save = (file: File) => {
    download(file);
    count('flyerDownloads');
    say(t('flyer.saved', { name: file.name }));
  };
  el('flyer-download').addEventListener('click', () => void run(save));
  el('flyer-share').addEventListener('click', () =>
    void run(async (file) => {
      if (!navigator.canShare({ files: [file] })) return save(file);
      try {
        await navigator.share({ files: [file], title: contentNow().title });
        count('flyerShares');
        say('');
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          delivered = false; // The person changed their mind.
          return void say('');
        }
        save(file);
      }
    }),
  );

  // ---------- ready
  form.querySelector<HTMLInputElement>(`[name=language][value=${pageLang()}]`)!.checked = true;
  zoomInput.max = String(MAX_ZOOM);
  const { picture: wanted = ownPicture ? 'event' : 'none', ...choices } = draft?.choices ?? {};
  if (draft) fillIn(form, choices);
  showColors();
  if (draft) fillIn(form, choices); // The colors and backgrounds of that template.
  showSuggestions();
  showFormat();
  el('event-picture').hidden = !ownPicture;
  if (draft?.photo) {
    uploaded = await findPhoto(id);
    if (uploaded && wanted === 'upload') select('upload');
    if (!uploaded) el('picture-message').textContent = t('flyer.photoAgain');
  }
  say('');
  el('flyer-app').hidden = false;
  el('flyer-page').classList.add('ready');
  drawNow();
  draw();
  if (ownPicture) {
    eventImage = await findPicture(ownPicture);
    if (eventImage) {
      // Not over something that the person chose meanwhile.
      if (version === 0 && (wanted === 'event' || (wanted === 'upload' && !uploaded))) select('event');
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
