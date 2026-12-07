import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'

/** "Alterações salvas" message that disappears after a few seconds. */
export function SavedMessage({ savedAt }: { savedAt: number | null }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!savedAt) return
    setVisible(true)
    const timer = setTimeout(() => setVisible(false), 3000)
    return () => clearTimeout(timer)
  }, [savedAt])

  return (
    <p role="status" className="flex h-6 items-center justify-center gap-1.5 text-sm font-medium text-emerald-700">
      {visible && (
        <>
          <Check className="size-4" aria-hidden />
          Alterações salvas
        </>
      )}
    </p>
  )
}
