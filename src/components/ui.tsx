import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-orange-100 ${className}`}>{children}</div>;
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
  secondary: 'bg-orange-100 text-orange-900 hover:bg-orange-200 disabled:opacity-50',
  ghost: 'text-orange-800 hover:bg-orange-50 disabled:opacity-50',
  danger: 'bg-white text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-50',
};
export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...p} className={`rounded-xl px-4 py-2.5 font-semibold transition active:scale-[0.98] ${variants[variant]} ${className}`} />;
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }) {
  const t = {
    neutral: 'bg-stone-100 text-stone-700',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
    blue: 'bg-sky-100 text-sky-800',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200';

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{children}</p>;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="text-center">
      <div className={`text-lg font-bold ${tone ?? 'text-stone-900'}`}>{value}</div>
      <div className="text-[11px] uppercase tracking-wide text-stone-500">{label}</div>
    </div>
  );
}

/** 50c stepper. */
export function AmountStepper({ value, onChange, max, min = 50 }: { value: number; onChange: (c: number) => void; max: number; min?: number }) {
  const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="h-11 w-11 rounded-xl bg-orange-100 text-xl font-bold disabled:opacity-40" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 50))} aria-label="Less">−</button>
      <div className="min-w-20 text-center text-2xl font-bold tabular-nums">{fmt(value)}</div>
      <button type="button" className="h-11 w-11 rounded-xl bg-orange-100 text-xl font-bold disabled:opacity-40" disabled={value + 50 > max} onClick={() => onChange(Math.min(max, value + 50))} aria-label="More">+</button>
    </div>
  );
}
