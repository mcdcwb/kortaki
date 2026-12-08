/** Round logo, or the first letter of the name when there is no logo. */
export function EstablishmentLogo({ name, logoUrl, size = 'size-12' }: { name: string; logoUrl: string | null; size?: string }) {
  return logoUrl ? (
    <img src={logoUrl} alt="" className={`${size} shrink-0 rounded-full object-cover ring-1 ring-zinc-200`} />
  ) : (
    <div
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-zinc-200 text-lg font-semibold text-zinc-600`}
      aria-hidden
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}
