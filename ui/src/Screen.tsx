// The one shape of every view and of every page of the factory: the heading
// with a short text, what the person can do there, the cards, and what is only
// worth reading after them. And the parts that say the same thing in the same
// way everywhere: still reading, nothing there, could not.
//
// None of them has a word of its own: the caller gives the sentence, in the
// language of that moment. Each puts the attributes it is given on its own
// element, a `data-testid` or a `role` among them.

import type { HTMLAttributes, ReactNode } from 'react'
import { Icon } from './icons'

type Attributes = Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'title'>

export interface ScreenProps extends Attributes {
  title: string
  /** A sentence, or paragraphs where there is more than one thing to say. */
  intro?: ReactNode
  /** The controls of the screen, the primary button last. Beside the heading, and under it where they do not fit. */
  actions?: ReactNode
  /** The cards. A failure to read comes first in them. */
  children: ReactNode
  /** Notes, sources, what is folded away. Nothing is drawn for null. */
  supplement?: ReactNode
  /** A `Dock`, on a screen whose main button has to stay in sight. */
  dock?: ReactNode
}

export function Screen({ title, intro, actions, children, supplement, dock, ...rest }: ScreenProps) {
  return (
    <div className="ahk-screen" {...rest}>
      <div className="ahk-screen-head">
        <div className="ahk-screen-title">
          <h2>{title}</h2>
          {typeof intro === 'string' ? <p>{intro}</p> : intro}
        </div>
        {actions ? <div className="ahk-screen-actions">{actions}</div> : null}
      </div>
      <div className="ahk-screen-body">{children}</div>
      {supplement ? <div className="ahk-screen-more">{supplement}</div> : null}
      {dock}
    </div>
  )
}

/** Being read for the first time. A later reading leaves what is there in place. */
export function Loading({ children, ...rest }: Omit<HTMLAttributes<HTMLParagraphElement>, 'className'>) {
  return (
    <p className="ahk-muted" {...rest}>
      {children}
    </p>
  )
}

/** Nothing to show: why, and what to do next, with a button for it where there is one. `small` is for one line among others in a card. */
export function Empty({ small, children, ...rest }: Attributes & { small?: boolean }) {
  return (
    <div className="ahk-empty" data-size={small ? 'small' : undefined} {...rest}>
      {small ? null : (
        <span className="ahk-empty-icon">
          <Icon name="tray" size={20} />
        </span>
      )}
      {children}
    </div>
  )
}

/** Something could not be read or done. `role="status"` is for what is read again by itself every few seconds: it interrupts nobody. */
export function Failure({ role = 'alert', children, ...rest }: Attributes) {
  return (
    <div className="ahk-notice ahk-failure" data-tone="error" role={role} {...rest}>
      {children}
    </div>
  )
}

/** The bar that stays at the lower edge of the page while the cards move under it: what there is to say, and the buttons below that. */
export function Dock({ notice, children, ...rest }: Attributes & { notice?: ReactNode }) {
  return (
    <div className="ahk-dock" {...rest}>
      {notice}
      <div className="ahk-dock-row">{children}</div>
    </div>
  )
}
