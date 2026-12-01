import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'md' | 'lg';
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-primary-500 text-white hover:bg-primary-600 active:bg-primary-700 shadow-sm shadow-primary-500/15',
      secondary:
        'bg-primary-100 text-primary-700 hover:bg-primary-200/80 active:bg-primary-200',
      outline:
        'bg-white text-slate-800 border border-slate-200 hover:border-primary-300 hover:bg-primary-50/50',
      danger:
        'bg-clinical-danger text-white hover:bg-red-700',
      ghost:
        'bg-transparent text-slate-700 hover:bg-primary-50 hover:text-primary-700',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      md: 'min-h-[44px] px-5 py-2.5 text-base',
      lg: 'min-h-[52px] px-6 py-3 text-base',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span
            aria-hidden="true"
            className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"
          />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
>(({ className, hasError, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full min-h-[48px] rounded-xl border bg-white px-4 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:border-primary-500',
        hasError ? 'border-clinical-danger focus-visible:ring-clinical-danger' : 'border-slate-200 hover:border-slate-300',
        className
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export function FormField({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-base font-medium text-slate-800">
        {label}
        {required && <span className="text-clinical-danger ml-1">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-sm text-slate-500">{hint}</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-clinical-danger flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function SurfaceCard({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'bg-white rounded-2xl border border-primary-100/90 shadow-sm shadow-primary-900/[0.03]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function AlertBanner({
  tone,
  title,
  message,
  className,
}: {
  tone: 'normal' | 'warning' | 'danger' | 'info';
  title?: string;
  message: string;
  className?: string;
}) {
  const styles = {
    normal: 'bg-clinical-normal-bg border-clinical-normal-border text-green-900',
    warning: 'bg-clinical-warning-bg border-clinical-warning-border text-amber-950',
    danger: 'bg-clinical-danger-bg border-clinical-danger-border text-red-950',
    info: 'bg-primary-50 border-primary-200 text-primary-900',
  };

  const icons = {
    normal: <CheckCircle2 className="w-5 h-5 text-clinical-normal shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="w-5 h-5 text-clinical-warning shrink-0 mt-0.5" />,
    danger: <AlertCircle className="w-5 h-5 text-clinical-danger shrink-0 mt-0.5" />,
    info: <Info className="w-5 h-5 text-primary-600 shrink-0 mt-0.5" />,
  };

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('rounded-xl border p-4 flex items-start gap-3 text-base', styles[tone], className)}
    >
      {icons[tone]}
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <p className="text-sm leading-relaxed">{message}</p>
      </div>
    </div>
  );
}

export function ClinicalStatusText({
  tone,
  label,
}: {
  tone: 'normal' | 'warning' | 'danger';
  label: string;
}) {
  const map = {
    normal: {
      text: 'text-clinical-normal',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
    },
    warning: {
      text: 'text-clinical-warning',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
    },
    danger: {
      text: 'text-clinical-danger',
      icon: <AlertCircle className="w-4 h-4 shrink-0" />,
    },
  };

  return (
    <span className={cn('inline-flex items-center gap-1.5 font-semibold text-sm', map[tone].text)}>
      {map[tone].icon}
      <span>{label}</span>
    </span>
  );
}
