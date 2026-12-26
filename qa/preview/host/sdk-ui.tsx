// A stand-in for `@kirocrew/app-sdk/ui`: the five components this app uses, styled by qa/preview/theme.css.
import { forwardRef, memo, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'

export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean; busy?: boolean }>(
  function Btn({ primary, danger, busy, type = 'button', className, onClick, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={['kc-btn', className].filter(Boolean).join(' ')}
        data-primary={primary || undefined}
        data-danger={danger || undefined}
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        onClick={busy ? undefined : onClick}
        {...rest}
      />
    )
  },
)

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={['kc-input', className].filter(Boolean).join(' ')} {...rest} />
})

export function Badge({ variant, children, className, ...rest }: { variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted'; children: ReactNode } & Omit<HTMLAttributes<HTMLSpanElement>, 'children'>) {
  return (
    <span className={['kc-badge', className].filter(Boolean).join(' ')} data-variant={variant} {...rest}>
      {children}
    </span>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="kc-pageheader">
      <div className="kc-pageheader-text">
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="kc-pageheader-actions">{actions}</div> : null}
    </header>
  )
}

/**
 * The dashboard draws Markdown through its sanitizer. Here a fenced code block is a `pre`, and the rest is paragraphs
 * of plain text, so nothing in the text can become markup.
 */
export const MarkdownRenderer = memo(function MarkdownRenderer({ content, readOnlyCode }: { content: string; readOnlyCode?: boolean }) {
  const parts = content.split(/^```[^\n]*\n([\s\S]*?)\n```$/m)
  return (
    <div className="kc-md" data-code={readOnlyCode ? 'copy-only' : 'runnable'}>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <pre key={index}>
            <code>{part}</code>
          </pre>
        ) : (
          part
            .split(/\n{2,}/)
            .filter((paragraph) => paragraph.trim())
            .map((paragraph, at) => <p key={`${index}-${at}`}>{paragraph}</p>)
        ),
      )}
    </div>
  )
})
