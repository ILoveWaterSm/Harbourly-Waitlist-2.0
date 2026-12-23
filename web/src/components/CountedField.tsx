'use client';
import { useState, type ComponentProps } from 'react';
import { TextAreaField } from './Field';

/** A longer answer with a limit, and how much of it is used. */
export function CountedField({ hint, max, ...rest }: Omit<ComponentProps<typeof TextAreaField>, 'maxLength' | 'onChange'> & { max: number }) {
  const [used, count] = useState(String(rest.defaultValue ?? '').length);
  return <TextAreaField {...rest} maxLength={max} onChange={(e) => count(e.target.value.length)} hint={<>{hint}{hint && ' '}{used.toLocaleString('en-GB')} of {max.toLocaleString('en-GB')} characters.</>} />;
}
