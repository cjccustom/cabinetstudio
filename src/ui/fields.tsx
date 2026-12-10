import { useContext, useEffect, useState, type ReactNode } from 'react';
import { ISection, SectionHost } from './InspectorSection';
import { fmt, parseLength } from '../units';

/** A dimension box that reads and writes shop fractions (23 1/4, 23-1/4, 23.25, 2' 6"). */
export function LengthInput(props: {
  id: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  allowAuto?: boolean;
  placeholder?: string;
  /** Shown but not editable (and why, as its tooltip). */
  disabled?: boolean;
  title?: string;
  /** Accessible name when no visible <label> points at it (e.g. a table cell). */
  label?: string;
}) {
  const { id, value, onChange, min = 0, allowAuto, placeholder, disabled, title, label } = props;
  const shown = value == null ? '' : fmt(value);
  const [text, setText] = useState(shown);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(shown); setBad(false); }, [shown]);

  const commit = () => {
    if (allowAuto && text.trim() === '') {
      if (value != null) onChange(null);
      return;
    }
    const v = parseLength(text);
    if (v == null || v < min) {
      setBad(true);
      return;
    }
    setBad(false);
    if (Math.abs(v - (value ?? NaN)) > 1e-6 || value == null) onChange(v);
    setText(fmt(v));
  };

  return (
    <input disabled={disabled}
      id={id}
      aria-label={label}
      className={`len${bad ? ' bad' : ''}`}
      value={text}
      placeholder={placeholder}
      inputMode="decimal"
      spellCheck={false}
      title={bad ? 'Use inches like 23 1/4, 23-1/4 or 23.25' : title}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        // Enter leaves the box, and leaving commits: once, so one edit is one undo step (it used to commit
        // here and again on the blur, two steps for one change)
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setText(shown); setBad(false); (e.target as HTMLInputElement).blur(); }
      }}
    />
  );
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  // In the docked inspector's panel and group views, each section folds (CS-654 W4)
  const host = useContext(SectionHost);
  if (host) return <ISection id={`${host.prefix}:${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 40)} title={title} defaultOpen={!host.shut} aside={aside}>{children}</ISection>;
  return (
    <section className="sec">
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}
