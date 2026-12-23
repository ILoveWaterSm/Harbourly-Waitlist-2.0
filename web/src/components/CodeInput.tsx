'use client';
import { useRef, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import s from './CodeInput.module.css';

const SIZE = 6;
/**
 * Six boxes for a 6-digit code. Digits only; a digit moves on; Backspace in an empty box goes back and clears it; arrows move;
 * a pasted code, or the phone's suggestion from the text message, fills every box. Calls `onCode` whenever the code is complete.
 */
export function CodeInput({ onCode, onChange, invalid, describedBy, id }: { onCode: (code: string) => void; onChange?: (code: string) => void; invalid?: boolean; describedBy?: string; id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const cells = () => [...box.current!.querySelectorAll('input')];
  const tell = () => { const code = cells().map((c) => c.value).join(''); onChange?.(code); if (code.length === SIZE) onCode(code); };
  const fill = (from: number, digits: string) => {
    const list = cells(); let i = from;
    for (const d of digits) if (i < SIZE) list[i++]!.value = d;
    list[Math.min(i, SIZE - 1)]!.focus(); tell();
  };
  const input = (i: number) => (e: FormEvent<HTMLInputElement>) => {
    const digits = e.currentTarget.value.replace(/\D/g, '');
    e.currentTarget.value = digits.slice(0, 1);
    if (digits) fill(digits.length >= SIZE ? 0 : i, digits); else tell();
  };
  const key = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    const list = cells(), at = e.currentTarget;
    if (e.key === 'Backspace' && !at.value && i > 0) { e.preventDefault(); list[i - 1]!.value = ''; list[i - 1]!.focus(); tell(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); list[i - 1]!.focus(); }
    else if (e.key === 'ArrowRight' && i < SIZE - 1) { e.preventDefault(); list[i + 1]!.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); tell(); }
    else if (e.key.length === 1 && !/\d/.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();
  };
  const paste = (i: number) => (e: ClipboardEvent) => {
    e.preventDefault();
    const digits = e.clipboardData.getData('text').replace(/\D/g, '');
    if (digits) fill(digits.length >= SIZE ? 0 : i, digits);
  };
  return (
    <div ref={box} className={s.cells} role="group" aria-label="6-digit code" aria-describedby={describedBy}>
      {Array.from({ length: SIZE }, (_, i) => (
        // No maxLength of 1: the phone's suggestion arrives as all six digits in the first box.
        <input key={i} id={i ? undefined : id} className={s.cell} aria-label={`Digit ${i + 1}`} inputMode="numeric" pattern="[0-9]*" autoComplete={i ? 'off' : 'one-time-code'}
          aria-invalid={invalid || undefined} onInput={input(i)} onKeyDown={key(i)} onPaste={paste(i)} onFocus={(e) => e.currentTarget.select()} />
      ))}
    </div>
  );
}
