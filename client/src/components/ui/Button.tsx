'use client';

import { ButtonHTMLAttributes, forwardRef } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: `
    bg-gradient-to-b from-emerald-400/90 via-emerald-500 to-emerald-600
    text-white border border-emerald-300/45
    shadow-[0_6px_20px_rgba(16,185,129,0.32),inset_0_1px_1px_rgba(255,255,255,0.4)]
    hover:from-emerald-400 hover:to-emerald-500 hover:shadow-[0_8px_24px_rgba(16,185,129,0.45),inset_0_1px_1px_rgba(255,255,255,0.5)]
    active:translate-y-[0.5px] active:brightness-95
  `,
  secondary: `
    aero-pill-dark
    active:translate-y-[0.5px]
  `,
  ghost: `
    bg-transparent text-[var(--color-text-secondary)] border border-transparent
    hover:bg-white/[0.06] hover:text-[var(--color-text-primary)] hover:border-white/[0.1]
    active:translate-y-[0.5px]
  `,
  danger: `
    bg-gradient-to-b from-rose-500 to-rose-600
    text-white border border-rose-300/40
    shadow-[0_6px_18px_rgba(244,63,94,0.32),inset_0_1px_1px_rgba(255,255,255,0.35)]
    hover:brightness-110 active:translate-y-[0.5px]
  `,
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-1.5 text-xs rounded-full',
  md: 'px-4.5 py-2 text-sm rounded-[var(--radius-md)]',
  lg: 'px-6 py-2.5 text-base rounded-[var(--radius-lg)]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, disabled, className = '', children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={`
          inline-flex items-center justify-center gap-2
          font-medium tracking-tight
          transition-all duration-200 cursor-pointer
          disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none
          ${variantStyles[variant]}
          ${sizeStyles[size]}
          ${className}
        `}
        {...props}
      >
        {loading && (
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
