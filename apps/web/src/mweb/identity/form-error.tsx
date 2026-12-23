/** Inline error under a form; reserves one line so the layout does not jump. */
export function FormError({
  id,
  message,
  className,
}: {
  id: string
  message: string | null
  className?: string
}) {
  return (
    <p
      id={id}
      role="alert"
      className={
        "min-h-5 text-center text-[14px] leading-5 font-medium text-pretty text-mw-danger " +
        (className ?? "")
      }
    >
      {message}
    </p>
  )
}
