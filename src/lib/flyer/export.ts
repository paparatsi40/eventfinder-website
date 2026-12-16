// From the canvas to a file. Everything happens in the browser.import { t } from '../../i18n/index.ts';


/** Letter, in points. */
const PAGE = { width: 612, height: 792 };

/** A PDF of one page with one JPEG, which needs no library. */
export function pdfOf(jpeg: Uint8Array, width: number, height: number, title: string): Uint8Array {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const hex = Array.from(title, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('').slice(0, title.length * 4);
  const drawing = `q ${PAGE.width} 0 0 ${PAGE.height} 0 0 cm /Flyer Do Q`;
  const objects: Uint8Array[][] = [
    [bytes('<< /Type /Catalog /Pages 2 0 R >>')],
    [bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
    [bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Contents 4 0 R /Resources << /XObject << /Flyer 5 0 R >> >> >>`)],
    [bytes(`<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`)],
    [
      bytes(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      bytes('\nendstream'),
    ],
    [bytes(`<< /Title <FEFF${hex}> /Producer (EventFinder) >>`)],
  ];
  const parts: Uint8Array[] = [];
  let at = 0;
  const push = (part: Uint8Array) => {
    parts.push(part);
    at += part.length;
  };
  push(bytes('%PDF-1.4\n'));
  const offsets = objects.map((body, i) => {
    const start = at;
    push(bytes(`${i + 1} 0 obj\n`));
    body.forEach(push);
    push(bytes('\nendobj\n'));
    return start;
  });
  const table = at;
  const entries = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  push(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`));
  push(bytes(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${table}\n%%EOF\n`));
  const all = new Uint8Array(at);
  let to = 0;
  for (const part of parts) {
    all.set(part, to);
    to += part.length;
  }
  return all;
}

const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(t('flyer.noMemory')))),
      type,
      quality,
    ),
  );

/** A PNG, or a PDF to print. */
export async function fileOf(canvas: HTMLCanvasElement, name: string, title: string, print: boolean): Promise<File> {
  if (!print) return new File([await blobOf(canvas, 'image/png')], `${name}.png`, { type: 'image/png' });
  const jpeg = new Uint8Array(await (await blobOf(canvas, 'image/jpeg', 0.93)).arrayBuffer());
  const pdf = pdfOf(jpeg, canvas.width, canvas.height, title);
  return new File([pdf as BlobPart], `${name}.pdf`, { type: 'application/pdf' });
}

export function download(file: File): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
