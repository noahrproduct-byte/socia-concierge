// The browser export's renderer (@remotion/web-renderer), for every place SOCIA renders a video or a frame: Make's
// export, the frames its review looks at, the Clipper, animated videos and the labs. Loaded only from here, so each
// render strokes outlined text the way the preview draws it (lib/studioClips/textStroke.ts).
import { withBrowserTextStroke } from "@/lib/studioClips/textStroke";

type WebRenderer = typeof import("@remotion/web-renderer");

export async function loadWebRenderer(): Promise<Pick<WebRenderer, "canRenderMediaOnWeb" | "renderMediaOnWeb" | "renderStillOnWeb">> {
  const wr = await import("@remotion/web-renderer");
  return {
    canRenderMediaOnWeb: wr.canRenderMediaOnWeb,
    renderMediaOnWeb: ((options) => withBrowserTextStroke(() => wr.renderMediaOnWeb(options))) as WebRenderer["renderMediaOnWeb"],
    renderStillOnWeb: ((options) => withBrowserTextStroke(() => wr.renderStillOnWeb(options))) as WebRenderer["renderStillOnWeb"],
  };
}
