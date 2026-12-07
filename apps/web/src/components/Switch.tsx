type SwitchProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Read by screen readers */
  label: string
}

/** On/off switch, like the phone's settings. */
export function Switch({ checked, onChange, label }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
        checked ? 'bg-zinc-900' : 'bg-zinc-300'
      }`}
    >
      <span
        className={`inline-block size-5 rounded-full bg-white shadow transition ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  )
}
