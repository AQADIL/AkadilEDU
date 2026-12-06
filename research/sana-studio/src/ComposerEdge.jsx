import { useId } from 'react';

export default function ComposerEdge() {
  const gradient = useId();
  return (
    <svg className="composer-edge" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--edge-blue)" />
          <stop offset="45%" stopColor="var(--edge-violet)" />
          <stop offset="100%" stopColor="var(--edge-cyan)" />
        </linearGradient>
      </defs>
      <rect
        className="edge-trace"
        x="1"
        y="1"
        width="calc(100% - 2px)"
        height="calc(100% - 2px)"
        rx="21"
        pathLength="100"
        stroke={`url(#${gradient})`}
      />
    </svg>
  );
}
