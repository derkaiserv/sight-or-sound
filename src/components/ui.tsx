"use client";
import type { ReactNode, ButtonHTMLAttributes } from "react";

export function Screen({ title, children, step }: { title: string; children: ReactNode; step?: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 py-8 sm:py-12">
      {step && <p className="mb-2 text-sm font-medium uppercase tracking-wide text-emerald-700">{step}</p>}
      <h1 className="mb-5 text-2xl font-bold leading-tight text-neutral-900 sm:text-3xl">{title}</h1>
      <div className="flex flex-1 flex-col gap-4 text-base leading-relaxed text-neutral-700">{children}</div>
    </main>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  const styles =
    variant === "primary"
      ? "bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-neutral-300 disabled:text-neutral-500"
      : "border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50";
  return (
    <button
      {...props}
      className={`min-h-12 w-full rounded-xl px-5 text-lg font-semibold motion-safe:transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${styles} ${className}`}
    />
  );
}

export function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-semibold text-neutral-900">{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 ${
              value === o.value ? "border-emerald-600 bg-emerald-50" : "border-neutral-300 bg-white"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="size-5 accent-emerald-600"
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">{children}</div>;
}
