import React from 'react';

export type ApqoraLogoVariant =
  | 'horizontal'
  | 'symbol'
  | 'icon'
  | 'dark-bg'
  | 'light-bg'
  | 'mono-dark'
  | 'mono-light';

interface ApqoraLogoProps {
  variant?: ApqoraLogoVariant;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  className?: string;
}

/**
 * Pure geometric APQORA monogram:
 * - Letter "A" built with a sweeping left emerald blade and right charcoal/white wing
 * - Subtle cyan diagonal accent inside the upper negative space
 * - Stepped emerald bridge symbolizing web-to-Android transformation
 */
export const ApqoraSymbol: React.FC<{
  className?: string;
  tone?: 'auto' | 'dark-bg' | 'light-bg' | 'mono-dark' | 'mono-light';
}> = ({ className = 'w-8 h-8', tone = 'auto' }) => {
  const isMonoDark = tone === 'mono-dark';
  const isMonoLight = tone === 'mono-light';

  const leftBlade = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#059669';
  const bridge = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#10B981';
  const cyanAccent = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#06B6D4';
  const rightWing = isMonoDark
    ? '#0F172A'
    : isMonoLight
    ? '#FFFFFF'
    : tone === 'dark-bg'
    ? '#F1F5F9'
    : '#0F172A';

  const rightWingClass = !isMonoDark && !isMonoLight && tone === 'auto' ? 'dark:fill-slate-100' : '';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left emerald apex blade */}
      <path d="M29.2 8L6 54H16.8L29.6 27.6L32.8 16.4L29.2 8Z" fill={leftBlade} />
      {/* Right geometric wing */}
      <path
        d="M32.2 8L29.8 18.2L37.4 33.4L47.2 54H58L34.8 8H32.2Z"
        fill={rightWing}
        className={rightWingClass}
      />
      {/* Cyan inner connector strut (upper negative-space signal) */}
      <path
        d="M29.8 19.6L23.8 31.8L31.4 27.4L34.1 22L29.8 19.6Z"
        fill={cyanAccent}
      />
      {/* Stepped emerald transformation crossbar */}
      <path
        d="M17.2 44.4L27.4 34.4H35.2L41.8 28L46.4 37.2L38.6 44.4H30.2L23.8 54H12.4L17.2 44.4Z"
        fill={bridge}
      />
      {/* Clear negative-space gap at lower-right junction */}
      {isMonoDark || isMonoLight ? (
        <path
          d="M33.2 46.8H43.4L46.8 54H37.4L33.2 46.8Z"
          fill={isMonoDark ? '#FFFFFF' : '#0F172A'}
        />
      ) : null}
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
    <path d="M29.4 13L11.5 49H21.2L30.2 30.8L33.4 20.6L29.4 13Z" fill="#059669" />
    <path d="M31.6 13L29.8 21.8L38.2 38.6L43.2 49H52.5L34.6 13H31.6Z" fill="#E2E8F0" />
    <path d="M30.2 21.8L25.4 31.6L32.8 27.6L34.8 23.6L30.2 21.8Z" fill="#06B6D4" />
    <path d="M21 41.2L29.2 33.4H35.2L40.4 28.4L44.2 35.8L37.8 41.2H31.4L24.2 49H16.6L21 41.2Z" fill="#10B981" />
    <path d="M34.8 43.2H41.6L44.8 49H38.6L34.8 43.2Z" fill="#0F172A" />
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
    return <ApqoraSymbol className={`${iconDims} ${className}`} tone="auto" />;
  }

  if (variant === 'icon') {
    return <ApqoraAppIcon className={`${iconDims} ${className}`} />;
  }

  const symbolTone =
    variant === 'dark-bg'
      ? 'dark-bg'
      : variant === 'light-bg'
      ? 'light-bg'
      : variant === 'mono-dark'
      ? 'mono-dark'
      : variant === 'mono-light'
      ? 'mono-light'
      : 'auto';

  const wordmarkColor =
    variant === 'dark-bg' || variant === 'mono-light'
      ? 'text-white'
      : variant === 'light-bg' || variant === 'mono-dark'
      ? 'text-[#0F172A]'
      : 'text-[#0F172A] dark:text-white';

  const taglineColor =
    variant === 'dark-bg' || variant === 'mono-light'
      ? 'text-slate-300'
      : 'text-slate-500 dark:text-slate-400';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <ApqoraSymbol className={iconDims} tone={symbolTone} />
      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-[0.09em] uppercase whitespace-nowrap ${textDims} ${wordmarkColor}`}
        >
          APQORA
        </span>
        {showTagline && (
          <span className={`mt-1 text-[10px] tracking-[0.04em] whitespace-nowrap ${taglineColor}`}>
            Turn Any Website Into an Android App.
          </span>
        )}
      </span>
    </span>
  );
};

/** Generate standalone SVG markup strings for real asset downloads on /brand */
export function getApqoraSvgMarkup(variant: ApqoraLogoVariant): string {
  if (variant === 'icon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512" fill="none">
  <rect width="64" height="64" rx="14" fill="#0F172A"/>
  <path d="M29.4 13L11.5 49H21.2L30.2 30.8L33.4 20.6L29.4 13Z" fill="#059669"/>
  <path d="M31.6 13L29.8 21.8L38.2 38.6L43.2 49H52.5L34.6 13H31.6Z" fill="#E2E8F0"/>
  <path d="M30.2 21.8L25.4 31.6L32.8 27.6L34.8 23.6L30.2 21.8Z" fill="#06B6D4"/>
  <path d="M21 41.2L29.2 33.4H35.2L40.4 28.4L44.2 35.8L37.8 41.2H31.4L24.2 49H16.6L21 41.2Z" fill="#10B981"/>
  <path d="M34.8 43.2H41.6L44.8 49H38.6L34.8 43.2Z" fill="#0F172A"/>
</svg>`;
  }

  const isMonoDark = variant === 'mono-dark';
  const isMonoLight = variant === 'mono-light';
  const isDarkBg = variant === 'dark-bg' || isMonoLight;
  const left = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#059669';
  const bridge = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#10B981';
  const cyan = isMonoDark ? '#0F172A' : isMonoLight ? '#FFFFFF' : '#06B6D4';
  const right = isMonoDark ? '#0F172A' : isDarkBg ? '#F1F5F9' : '#0F172A';
  const symbolPaths = `
    <path d="M29.2 8L6 54H16.8L29.6 27.6L32.8 16.4L29.2 8Z" fill="${left}"/>
    <path d="M32.2 8L29.8 18.2L37.4 33.4L47.2 54H58L34.8 8H32.2Z" fill="${right}"/>
    <path d="M29.8 19.6L23.8 31.8L31.4 27.4L34.1 22L29.8 19.6Z" fill="${cyan}"/>
    <path d="M17.2 44.4L27.4 34.4H35.2L41.8 28L46.4 37.2L38.6 44.4H30.2L23.8 54H12.4L17.2 44.4Z" fill="${bridge}"/>
  `;

  if (variant === 'symbol') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512" fill="none">${symbolPaths}</svg>`;
  }

  const bgRect = isDarkBg
    ? '<rect width="340" height="88" rx="12" fill="#0F172A"/>'
    : '<rect width="340" height="88" rx="12" fill="#FFFFFF"/>';
  const textFill = isDarkBg ? '#FFFFFF' : '#0F172A';
  const subFill = isDarkBg ? '#CBD5E1' : '#64748B';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 88" width="680" height="176" fill="none">
  ${bgRect}
  <g transform="translate(20, 12)">${symbolPaths}</g>
  <text x="98" y="48" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="800" font-size="30" letter-spacing="2.8" fill="${textFill}">APQORA</text>
  <text x="99" y="65" font-family="DM Sans, Arial, sans-serif" font-size="9.5" letter-spacing="0.4" fill="${subFill}">TURN ANY WEBSITE INTO AN ANDROID APP.</text>
</svg>`;
}
