/** Round profile photo, or the first letter of the name when there is no photo. */
export function Avatar({
  name,
  url,
  size = 'size-12',
  textSize = 'text-lg',
}: {
  name: string
  url: string | null | undefined
  size?: string
  textSize?: string
}) {
  return url ? (
    <img src={url} alt="" className={`${size} shrink-0 rounded-full object-cover ring-1 ring-zinc-200`} />
  ) : (
    <div
      className={`${size} ${textSize} flex shrink-0 items-center justify-center rounded-full bg-zinc-200 font-semibold text-zinc-600`}
      aria-hidden
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}
