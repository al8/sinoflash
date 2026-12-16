import { useEffect, useState } from 'react'
import { type Dictionary, loadDictionary } from '../lib/dictionary.ts'

/** The bundled dictionary, or null while it loads (first use takes a moment). */
export function useDictionary(): { dict: Dictionary | null; error: string | null } {
  const [dict, setDict] = useState<Dictionary | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    loadDictionary()
      .then((d) => live && setDict(d))
      .catch((e: unknown) => live && setError(String(e)))
    return () => {
      live = false
    }
  }, [])
  return { dict, error }
}
