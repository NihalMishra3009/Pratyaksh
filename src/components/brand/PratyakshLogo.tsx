import React from 'react';

interface PratyakshLogoProps {
  onClick?: () => void;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'dark' | 'light';
}

export const HelmIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Outer rim */}
    <circle cx="32" cy="32" r="19" stroke="#F25A1C" strokeWidth="3.2" />
    {/* Inner hub ring */}
    <circle cx="32" cy="32" r="6.2" stroke="#F25A1C" strokeWidth="2.8" />
    <circle cx="32" cy="32" r="2.2" fill="#F25A1C" />
    {/* 8 spokes + protruding handles */}
    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
      <g key={deg} transform={`rotate(${deg} 32 32)`}>
        <line x1="32" y1="25.8" x2="32" y2="6.5" stroke="#F25A1C" strokeWidth="3" strokeLinecap="round" />
        <circle cx="32" cy="5.5" r="2.3" fill="#F25A1C" />
      </g>
    ))}
  </svg>
);

export const PratyakshLogo: React.FC<PratyakshLogoProps> = ({
  onClick,
  showWordmark = true,
  size = 'md',
  tone = 'dark',
}) => {
  const iconSize = size === 'lg' ? 'w-11 h-11' : size === 'sm' ? 'w-7 h-7' : 'w-9 h-9';
  const textClass =
    size === 'lg'
      ? 'text-[19px]'
      : size === 'sm'
        ? 'text-[15px]'
        : 'text-[18px]';

  const content = (
    <span className="inline-flex items-center gap-2.5 select-none">
      <HelmIcon className={iconSize} />
      {showWordmark && (
        <span
          className={`${textClass} font-extrabold uppercase tracking-[0.06em] ${
            tone === 'light' ? 'text-white' : 'text-[#0E1117]'
          }`}
          style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
        >
          PRATYAKSH
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F25A1C]"
      >
        {content}
      </button>
    );
  }

  return content;
};
