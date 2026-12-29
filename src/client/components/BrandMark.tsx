export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="harbor-gradient" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2aa699" />
          <stop offset="0.55" stopColor="#147a73" />
          <stop offset="1" stopColor="#0b5653" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#harbor-gradient)" />
      <rect x="2.5" y="2.5" width="59" height="59" rx="17.5" stroke="white" strokeOpacity="0.22" />
      <path
        d="M17 40c5.2-5.2 10.2-5.2 15 0s9.8 5.2 15 0"
        stroke="white"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <path d="M32 17v17m-7.5-10h15" stroke="white" strokeWidth="4" strokeLinecap="round" />
      <circle cx="32" cy="15.5" r="3" fill="white" />
    </svg>
  );
}
