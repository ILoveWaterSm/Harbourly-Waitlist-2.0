'use client';
import { useState, type ComponentProps } from 'react';
import s from './Field.module.css';

export function Reveal(props: ComponentProps<'input'>) {
  const [seen, setSeen] = useState(false);
  return (
    <div className={s.reveal}>
      <input {...props} type={seen ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} />
      <button type="button" className={s.eye} aria-pressed={seen} aria-label="Show password" onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button>
    </div>
  );
}
