import { useState, type FormEvent } from 'react'
import { ApiError } from './api'

/**
 * Handles the common parts of a form that talks to the API: "loading" state,
 * error per field and a general error message.
 */
export function useFormSubmit(action: () => Promise<unknown>) {
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setFieldErrors({})
    setFormError(null)

    try {
      await action()
    } catch (error) {
      if (error instanceof ApiError) {
        const hasFieldErrors = Object.keys(error.fieldErrors).length > 0
        setFieldErrors(error.fieldErrors)
        setFormError(hasFieldErrors ? null : error.message)
      } else {
        setFormError('Erro inesperado. Tente novamente.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  /** Clears a field's error when the user edits it. */
  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!current[field]) return current
      const { [field]: _removed, ...rest } = current
      return rest
    })
  }

  return { handleSubmit, submitting, fieldErrors, formError, clearFieldError }
}
