'use client';
import { useEffect, useRef, useState } from 'react';
import s from './page.module.css';

/** One line (two on a phone) that fades out only when there's more; the row opens it on hover or focus. */
export function Bio({ children }: { children: string }) {
  const box = useRef<HTMLParagraphElement>(null), text = useRef<HTMLSpanElement>(null), [cut, setCut] = useState(false);
  useEffect(() => {
    const measure = () => {
      if (!text.current || !box.current) return;
      const lines = matchMedia('(max-width: 640px)').matches ? 2 : 1;
      setCut(text.current.getBoundingClientRect().height > lines * parseFloat(getComputedStyle(box.current).lineHeight) + 2);
    };
    const watch = new ResizeObserver(measure);
    if (text.current) watch.observe(text.current);
    return () => watch.disconnect();
  }, []);
  return <p ref={box} className={cut ? `${s.bio} ${s.cut}` : s.bio}><span ref={text}>{children}</span></p>;
}
