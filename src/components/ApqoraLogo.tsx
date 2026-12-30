import React from 'react';

interface ApqoraLogoProps {
  variant?: 'horizontal' | 'symbol' | 'icon' | 'mono-dark' | 'mono-light';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  className?: string;
}

export const ApqoraSymbol: React.FC<{
  className?: string;
  mono?: 'dark' | 'light';
}> = ({ className = 'w-8 h-8', mono }) => {
  const emerald = mono === 'dark' ? '#0F172A' : mono === 'light' ? '#FFFFFF' : '#059669';
  const emeraldBright = mono === 'dark' ? '#0F172A' : mono === 'light' ? '#FFFFFF' : '#00A66C';
  const cyan = mono === 'dark' ? '#0F172A' : mono === 'light' ? '#FFFFFF' : '#06B6D4';
  const rightLeg = mono === 'dark' ? '#0F172A' : mono === 'light' ? '#FFFFFF' : '#0F172A';
  const notch = mono === 'dark' ? '#FFFFFF' : mono === 'light' ? '#0F172A' : '#E2E8F0';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M31.4 8L8 54H20.4L31.4 31.6L28.6 25.4L31.4 8Z" fill={emerald} />
      <path
        d="M32.6 8L29.6 24.8L37.2 40.4L44 54H56L32.6 8Z"
        fill={rightLeg}
        className={mono ? '' : 'dark:fill-slate-100'}
      />
      <path d="M15.4 40.2L32.4 29L39.8 36.6L25.4 41.2L19.6 54H8L15.4 40.2Z" fill={emeraldBright} />
      <path d="M32.4 19L26.2 31.8L36.2 26.2L32.4 19Z" fill={cyan} />
      <path
        d="M41.2 42.8L35.2 46.2L40.4 54H50.8L41.2 42.8Z"
        fill={notch}
        className={mono ? '' : 'fill-white dark:fill-[#0B1117]'}
      />
    </svg>
  );
};

export const ApqoraAppIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="14" fill="#0F172A" />
    <path d="M31.4 13L13 49H23.2L31.4 31.8L29.1 26.8L31.4 13Z" fill="#059669" />
    <path d="M32.6 13L30.2 26.2L36.2 38.6L41.8 49H51L32.6 13Z" fill="#1E293B" />
    <path d="M18.6 38.5L32.2 29.6L38.2 35.8L26.8 39.2L22.2 49H13L18.6 38.5Z" fill="#00A66C" />
    <path d="M32.2 21.8L27.4 31.6L35.4 27.2L32.2 21.8Z" fill="#06B6D4" />
    <path d="M39.2 40.4L34.6 43.2L38.6 49H46.8L39.2 40.4Z" fill="#E2E8F0" />
  </svg>
);

export const ApqoraLogo: React.FC<ApqoraLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconDims =
    size === 'sm' ? 'w-6 h-6' : size === 'lg' ? 'w-10 h-10' : size === 'xl' ? 'w-14 h-14' : 'w-8 h-8';
  const textDims =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
      ? 'text-2xl'
      : size === 'xl'
      ? 'text-3xl'
      : 'text-lg';

  if (variant === 'symbol') {
    return <ApqoraSymbol className={`${iconDims} ${className}`} />;
  }

  if (variant === 'icon') {
    return <ApqoraAppIcon className={`${iconDims} ${className}`} />;
  }

  const mono = variant === 'mono-dark' ? 'dark' : variant === 'mono-light' ? 'light' : undefined;
  const wordmarkColor =
    variant === 'mono-dark'
      ? 'text-slate-900'
      : variant === 'mono-light'
      ? 'text-white'
      : 'text-slate-900 dark:text-white';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <ApqoraSymbol className={iconDims} mono={mono} />
      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-[0.07em] uppercase whitespace-nowrap ${textDims} ${wordmarkColor}`}
        >
          APQORA
        </span>
        {showTagline && (
          <span className="mt-1 text-[10px] tracking-[0.04em] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Turn Any Website Into an Android App
          </span>
        )}
      </span>
    </span>
  );
};
