// The page's own small pictures: one for each view of the nav, and a few that stand beside a text (a folder, a way
// out to another window, an empty tray). Each is drawn here as a few lines in the text's own colour, so it follows
// every theme, and none carries a meaning by itself: the words beside it say the same, and a screen reader skips it.

import type { ReactNode } from 'react'

export type IconName = 'live' | 'factory' | 'agents' | 'spend' | 'kit' | 'folder' | 'out' | 'tray'

const SHAPES: Record<IconName, ReactNode> = {
  // A heartbeat: what moves now.
  live: <path d="M3 12h4l2.5-6.5 4.5 13 2.5-6.5H21" />,
  // A saw-tooth roof.
  factory: (
    <>
      <path d="M3 20V10.5l5.5 3.5v-3.5L14 14V5h5.5v15H3z" />
      <path d="M7.5 16.5h1.5M12.5 16.5H14" />
    </>
  ),
  // A head with two eyes and an aerial.
  agents: (
    <>
      <rect x="4.5" y="8" width="15" height="11.5" rx="3" />
      <path d="M12 8V5M2.5 13v2.5M21.5 13v2.5" />
      <circle cx="12" cy="3.75" r="1.25" />
      <path d="M9.25 13.25v1.5M14.75 13.25v1.5" />
    </>
  ),
  // A round whole with one share cut out.
  spend: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5V12l6 6" />
    </>
  ),
  // A box.
  kit: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    </>
  ),
  folder: <path d="M3 8a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z" />,
  // An arrow that leaves a frame.
  out: (
    <>
      <path d="M14 4h6v6M20 4l-8.5 8.5" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </>
  ),
  tray: (
    <>
      <path d="M4 13l2.5-7.5h11L20 13v4.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V13z" />
      <path d="M4 13h4.5l1 2.5h5l1-2.5H20" />
    </>
  ),
}

export function Icon({ name, size = 18, className = 'ahk-icon' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {SHAPES[name]}
    </svg>
  )
}
