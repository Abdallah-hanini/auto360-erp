'use client';

import { createTranslator, type Locale } from '@erp/localization';
import { useState, type ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { inputClass } from './ui';

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Lists shorter than this are quicker to read than to search. */
export const SEARCHABLE_FROM = 9;

/**
 * A native select with a box above it that narrows a long list. The form field, its name and its
 * keyboard behaviour stay those of the select; the chosen option never disappears.
 */
export function SearchSelect({
  locale,
  options,
  className,
  defaultValue = '',
  value: controlled,
  onValueChange,
  ...props
}: Omit<ComponentProps<'select'>, 'value' | 'onChange' | 'defaultValue' | 'children'> & {
  /** Set both to control the choice from outside. */
  value?: string;
  onValueChange?: (value: string) => void;
  locale: Locale;
  options: Option[];
  defaultValue?: string;
}) {
  const t = createTranslator(locale);
  const [query, setQuery] = useState('');
  const [own, setOwn] = useState(defaultValue || (options.find((o) => !o.disabled || !o.value)?.value ?? ''));
  const value = controlled ?? own;
  const setValue = (next: string) => {
    setOwn(next);
    onValueChange?.(next);
  };
  const long = options.length >= SEARCHABLE_FROM;
  const wanted = query.trim().toLocaleLowerCase(locale);
  const matches = wanted
    ? options.filter((o) => o.label.toLocaleLowerCase(locale).includes(wanted))
    : options;
  const shown = options.filter((o) => o.value === value || matches.includes(o));

  const select = (
    <select
      {...props}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      className={cn(inputClass, className)}
    >
      {shown.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
  if (!long) return select;
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter here only narrows the list; it must not send the form.
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const first = matches.find((o) => o.value);
          if (first) setValue(first.value);
        }}
        aria-label={t('select.filter')}
        placeholder={t('select.filter')}
        aria-controls={props.id}
        className={cn(inputClass, 'min-h-9 font-normal')}
      />
      {select}
      {wanted && !matches.length ? (
        <span role="status" className="text-xs font-normal text-[var(--color-text-muted)]">
          {t('select.noMatch')}
        </span>
      ) : null}
    </span>
  );
}
