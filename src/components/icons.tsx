import { type SVGProps } from 'react';

/* 16px line icons, stroke-width 1.6, currentColor, institutional line style */
export const Icon = ({ children, ...rest }: SVGProps<SVGSVGElement>) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" {...rest}>
    {children}
  </svg>
);

export const IconDashboard = () => (
  <Icon>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </Icon>
);

export const IconPolicy = () => (
  <Icon>
    <rect x="8" y="2" width="12" height="18" rx="2" ry="2" />
    <path d="M10 6h14M10 10h10M10 14h8M10 18h6M16 2v20" />
  </Icon>
);

export const IconFeed = () => (
  <Icon>
    <path d="M3 12l2-3 2 3 2-3 2 3 2-3 2 3M21 12a1 1 0 0 1-1 1H4a1 1 0 0 1 0-2h16a1 1 0 0 1 1 1" />
  </Icon>
);

export const IconClaims = () => (
  <Icon>
    <rect x="8" y="2" width="12" height="18" rx="2" ry="2" />
    <path d="M10 6h12M10 10h10M10 14h10M10 18h10M16 2v20" />
  </Icon>
);

export const IconAgent = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M5 20a7 7 0 0 1 14 0v-3a4 4 0 0 0-7-4h-1a4 4 0 0 0-4 4z" />
  </Icon>
);

export const IconRates = () => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M6 18l12-12" />
  </Icon>
);

export const IconShield = () => (
  <Icon>
    <path d="M12 22c-4.97-6.67-9-10.49-9-13 0-2.5 1.42-3.58 3-4.65 3.14-2.12 5.39-1.07 6 0.64 0.61-1.71 2.86-2.76 6 0.64 1.58 1.07 3 2.15 3 4.65 0 2.51-4.03 6.33-9 13z" />
  </Icon>
);

export const IconStress = () => (
  <Icon>
    <path d="M3 16l3-6 3 3 3-4 3 4 3-3 3 6M21 16a1 1 0 0 1-1 1H4a1 1 0 0 1 0-2h16a1 1 0 0 1 1 1" />
  </Icon>
);

export const IconUser = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M5 20a7 7 0 0 1 14 0v-3a4 4 0 0 0-7-4h-1a4 4 0 0 0-4 4z" />
  </Icon>
);

export const IconOfficer = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M5 20a7 7 0 0 1 14 0v-3a4 4 0 0 0-7-4h-1a4 4 0 0 0-4 4z" />
    <circle cx="16" cy="6" r="1.5" />
  </Icon>
);

export const IconManager = () => (
  <Icon>
    <rect x="3" y="7" width="18" height="12" rx="2" ry="2" />
    <path d="M3 17h18M12 7l3 4" />
  </Icon>
);

export const IconCheck = () => (
  <Icon>
    <path d="M20 6L9 17l-5-5" />
  </Icon>
);

export const IconX = () => (
  <Icon>
    <path d="M18 6L6 18M6 6l12 12" />
  </Icon>
);

export const IconClock = () => (
  <Icon>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </Icon>
);

export const IconReset = () => (
  <Icon>
    <path d="M1 4v4a8 8 0 0 0 8 8h4M5 4h4a4 4 0 0 1 4 4" />
  </Icon>
);

export const IconSearch = () => (
  <Icon>
    <circle cx="11" cy="11" r="8" />
    <path d="M21 21l-4.3-4.3" />
  </Icon>
);
