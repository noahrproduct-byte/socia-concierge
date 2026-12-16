// Measures where the person's head is in a clip's stored stills, in the browser, with the person finder the cut-out
// already loads (matte.ts). One reading a still, of the raw footage (heads.ts turns it into what the viewer sees).
// Nothing leaves the computer but the numbers. null when it could not be measured: never a reading that says
// "nobody" because the finder or a still did not load.
import type { ClipHead } from "./heads";
import { headToChin, MAX_HEADS } from "./heads";
import { personIn } from "./lookAtCut";
import { loadSegmenter, MATTE_WIDTH } from "./matte";
import { headOf } from "./placement";

/** `until` is when to give up (performance.now()), whatever it is waiting for; a clip not finished by then is not measured at all. */
export async function measureHeads(stills: { t: number; url: string }[], until = Infinity, most = MAX_HEADS): Promise<ClipHead[] | null> {
  if (until === Infinity) return read(stills, until, most);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), Math.max(0, until - performance.now())); });
  return Promise.race([read(stills, until, most), late]).finally(() => clearTimeout(timer));
}

async function read(stills: { t: number; url: string }[], until: number, most: number): Promise<ClipHead[] | null> {
  if (!stills.length || typeof document === "undefined") return null;
  try {
    const seg = await loadSegmenter();
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!seg || !ctx) return null;
    const out: ClipHead[] = [];
    for (const s of stills.slice(0, most)) {
      if (performance.now() > until) return null;
      const img = new Image();
      img.crossOrigin = "anonymous"; img.src = s.url;
      await img.decode();
      canvas.width = MATTE_WIDTH; canvas.height = Math.max(1, Math.round((MATTE_WIDTH * img.naturalHeight) / Math.max(1, img.naturalWidth)));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const { head, body, widths } = personIn(seg, canvas);
      out.push({ t: s.t, head: body && (headToChin(widths) ?? head ?? headOf(body)) });
    }
    return out;
  } catch {
    return null;
  }
}
