'use client';
import { useState, type ComponentProps } from 'react';
import { TextAreaField } from './Field';

/** A longer answer with a limit, and how much of it is used. */
export function CountedField({ hint, max, onType, ...rest }: Omit<ComponentProps<typeof TextAreaField>, 'maxLength' | 'onChange'> & { max: number; onType?: (text: string) => void }) {
  const [used, count] = useState(String(rest.defaultValue ?? '').length);
  return <TextAreaField {...rest} maxLength={max} onChange={(e) => { count(e.target.value.length); onType?.(e.target.value); }} hint={<>{hint}{hint && ' '}{used.toLocaleString('en-GB')} of {max.toLocaleString('en-GB')} characters.</>} />;
}
