'use client';
import { useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import s from './Gallery.module.css';

/** One large image at a time, shown whole. Swipe, use the arrows, or pick a small one. */
export function Gallery({ name, images }: { name: string; images: { src: string; caption: string | null }[] }) {
  const track = useRef<HTMLUListElement>(null), [at, setAt] = useState(0), many = images.length > 1;
  const go = (n: number) => {
    const el = track.current;
    if (!el || n < 0 || n >= images.length) return;
    el.scrollTo({ left: n * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const alt = (i: number) => images[i]!.caption ?? `Image ${i + 1} from ${name}`;
  return (
    <div className={s.gallery} role="group" aria-label={`${name}’s showcase`}>
      <div className={s.stage}>
        <ul ref={track} className={s.track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {images.map((image, i) => <li key={i} aria-hidden={i !== at}><img src={image.src} alt={alt(i)} loading={i ? 'lazy' : undefined} /></li>)}
        </ul>
        {many && <>
          <button type="button" className={`${s.arrow} ${s.back}`} aria-label="Previous image" aria-disabled={at === 0} onClick={() => go(at - 1)}><Icon name="chevron-left" /></button>
          <button type="button" className={`${s.arrow} ${s.on}`} aria-label="Next image" aria-disabled={at === images.length - 1} onClick={() => go(at + 1)}><Icon name="chevron-right" /></button>
        </>}
      </div>
      {(many || images[0]!.caption) && (
        <p className={s.foot} aria-live="polite"><span>{images[at]!.caption}</span>{many && <span className={s.position}>{at + 1} of {images.length}</span>}</p>
      )}
      {many && (
        <ul className={s.thumbs}>
          {images.map((image, i) => (
            <li key={i}><button type="button" className={s.thumb} aria-label={`Show image ${i + 1}`} aria-current={i === at} onClick={() => go(i)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.src} alt="" />
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
