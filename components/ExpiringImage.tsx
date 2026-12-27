"use client";

import { useState, type ImgHTMLAttributes, type ReactNode } from "react";

/**
 * A picture whose link can die (TikTok's and Instagram's are signed and expire): the fallback takes its place, never a
 * broken image. Give it `key={src}` where the source can change in place.
 */
export default function ExpiringImage({ src, fallback, ...img }: { src: string | null | undefined; fallback: ReactNode } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError">) {
  const [dead, setDead] = useState(false);
  if (!src || dead) return <>{fallback}</>;
  // A link can fail before React attaches onError (the page is server-rendered), so the first look checks too.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...img} alt={img.alt ?? ""} src={src} onError={() => setDead(true)} ref={(el) => { if (el?.complete && el.naturalWidth === 0) setDead(true); }} />;
}
