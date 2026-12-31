"use client";

import { useEffect, useRef, useState } from "react";

/** A plain image: decorative stills, already sized, so next/image would add nothing. One that can't load leaves its space empty, with no broken icon. */
export default function Still({ src, alt = "", className, style }: { src: string; alt?: string; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const i = ref.current;
    // It can have failed before this code ran.
    setFailed(Boolean(i && i.complete && i.naturalWidth === 0));
  }, [src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} src={src} alt={alt} className={className} loading="lazy" onError={() => setFailed(true)} style={failed ? { ...style, visibility: "hidden" } : style} />
  );
}
