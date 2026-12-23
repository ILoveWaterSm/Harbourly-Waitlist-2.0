import type { ComponentProps, ReactNode } from 'react';
import { Icon } from './Icon';
import { Reveal } from './Reveal';
import s from './Field.module.css';

type Wrap = { label: string; name: string; hint?: ReactNode; error?: string; optional?: boolean };
const described = (p: Wrap) => [p.error && `${p.name}-error`, p.hint && `${p.name}-hint`].filter(Boolean).join(' ') || undefined;

/** Label, control, hint, error. The error names the problem and the way out. */
export function Field({ label, name, hint, error, optional, children }: Wrap & { children: ReactNode }) {
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={name}>{label}{optional && <span className={s.optional}> (optional)</span>}</label>
      {children}
      {error && <p className={s.error} id={`${name}-error`}><Icon name="alert-circle" size={16} />{error}</p>}
      {hint && <p className={s.hint} id={`${name}-hint`}>{hint}</p>}
    </div>
  );
}
const split = <T extends Wrap>({ label, hint, error, optional, ...rest }: T) => ({ wrap: { label, hint, error, optional, name: rest.name }, rest });

export function TextField(props: Wrap & Omit<ComponentProps<'input'>, 'className' | 'name'>) {
  const { wrap, rest } = split(props);
  return <Field {...wrap}><input id={props.name} {...rest} className={s.control} aria-invalid={!!props.error || undefined} aria-describedby={described(props)} /></Field>;
}
export function SelectField(props: Wrap & Omit<ComponentProps<'select'>, 'className' | 'name'>) {
  const { wrap, rest } = split(props);
  return <Field {...wrap}><select id={props.name} {...rest} className={`${s.control} ${s.select}`} aria-invalid={!!props.error || undefined} aria-describedby={described(props)} /></Field>;
}
export function TextAreaField(props: Wrap & Omit<ComponentProps<'textarea'>, 'className' | 'name'>) {
  const { wrap, rest } = split(props);
  return <Field {...wrap}><textarea id={props.name} {...rest} className={`${s.control} ${s.area}`} aria-invalid={!!props.error || undefined} aria-describedby={described(props)} /></Field>;
}
/** A password, with a way to see what was typed. */
export function PasswordField(props: Wrap & Omit<ComponentProps<'input'>, 'className' | 'name' | 'type'>) {
  const { wrap, rest } = split(props);
  return <Field {...wrap}><Reveal id={props.name} {...rest} className={`${s.control} ${s.secret}`} aria-invalid={!!props.error || undefined} aria-describedby={described(props)} /></Field>;
}
/** Several inputs that answer one question. */
export function FieldGroup({ label, name, hint, error, children }: Wrap & { children: ReactNode }) {
  return (
    <fieldset className={s.group} aria-describedby={described({ label, name, hint, error })}>
      <legend className={s.label}>{label}</legend>
      <div className={s.field}>
        {children}
        {error && <p className={s.error} id={`${name}-error`}><Icon name="alert-circle" size={16} />{error}</p>}
        {hint && <p className={s.hint} id={`${name}-hint`}>{hint}</p>}
      </div>
    </fieldset>
  );
}
/** One input inside a group, with a small label of its own. */
export function Part({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className={s.part}><label className={s.hint} htmlFor={id}>{label}</label>{children}</div>;
}
export const control = s.control!, select = `${s.control} ${s.select}`;

export function Choice({ title, children, ...rest }: { title: string; children?: ReactNode } & Omit<ComponentProps<'input'>, 'className' | 'type' | 'title'>) {
  return <label className={s.choice}><input {...rest} type="radio" className={s.radio} /><span><b>{title}</b>{children && <small>{children}</small>}</span></label>;
}
export function Checkbox({ name, error, children, ...rest }: { name: string; error?: string; children: ReactNode } & Omit<ComponentProps<'input'>, 'className' | 'type' | 'name'>) {
  return (
    <div className={s.field}>
      <label className={s.check}><input {...rest} type="checkbox" name={name} className={s.box} aria-invalid={!!error || undefined} aria-describedby={error && `${name}-error`} /><span>{children}</span></label>
      {error && <p className={s.error} id={`${name}-error`}><Icon name="alert-circle" size={16} />{error}</p>}
    </div>
  );
}
