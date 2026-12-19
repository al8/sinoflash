// /d/<token>: a deck someone shared by link. Anyone can study it straight away, no account
// needed; it's kept under "Shared with me" in the deck menus of Learn, Drill and Stats.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  type CopyResult,
  type OpenResult,
  copySharedDeck,
  openSharedDeck,
  removeSharedDeck,
} from '../cloud/share.ts'
import { db } from '../db/db.ts'
import { sharedDeckKey } from '../db/decks.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { hanziText, pinyinFor } from '../lib/display.ts'

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`

export default function SharedDeckPage() {
  const { token = '' } = useParams()
  const settings = useSettings()
  const navigate = useNavigate()
  const [opened, setOpened] = useState<{ token: string; result: OpenResult } | null>(null)
  const [copied, setCopied] = useState<CopyResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const kept = useLiveQuery(() => db.sharedDecks.get(token), [token])
  const mine = useLiveQuery(
    () => db.decks.filter((d) => d.shareToken === token && !d.deletedAt).first(),
    [token],
  )

  useEffect(() => {
    let live = true
    void openSharedDeck(token).then((result) => live && setOpened({ token, result }))
    return () => {
      live = false
    }
  }, [token])

  const result = opened?.token === token ? opened.result : null
  // What's shown: the kept copy (it follows later syncs) once the link has been checked.
  const deck = kept && !kept.removedAt && kept.cards ? kept : result?.deck
  const cards = deck?.cards ?? []
  const key = encodeURIComponent(sharedDeckKey(token))

  if (!result)
    return (
      <section className="shared-deck">
        <p className="muted">Opening the shared deck…</p>
      </section>
    )

  if (!deck)
    return (
      <section className="shared-deck">
        <h1>Shared deck</h1>
        {result.state === 'offline' ? (
          <p className="warn-text">{result.message}</p>
        ) : (
          <p>
            This deck isn't shared any more, or the link is wrong. Ask whoever sent it for a new
            link.
          </p>
        )}
        <p>
          <Link to="/drill">Go to Drill</Link>
        </p>
      </section>
    )

  return (
    <section className="shared-deck">
      <p className="muted small">Shared deck</p>
      <h1>{deck.name}</h1>
      <p className="muted">
        {words(cards.length)}
        {mine && ' · this is your deck: edit it in the Library'}
      </p>
      {result.state === 'gone' && (
        <p className="warn-text small" role="status">
          This deck isn't shared any more. You can still study the copy kept here.
        </p>
      )}
      {result.state === 'offline' && (
        <p className="warn-text small" role="status">
          {result.message} Showing the copy kept here.
        </p>
      )}

      <div className="row shared-deck-actions">
        <button
          className="primary"
          disabled={!cards.length}
          onClick={() => navigate(`/learn?deck=${key}`)}
        >
          Learn
        </button>
        <button
          className="primary"
          disabled={!cards.length}
          onClick={() => navigate(`/drill?deck=${key}`)}
        >
          Drill
        </button>
        {!mine && (
          <button
            disabled={busy || !cards.length}
            onClick={() => {
              setBusy(true)
              setError(null)
              copySharedDeck(deck)
                .then(setCopied)
                .catch((e: Error) => setError(e.message))
                .finally(() => setBusy(false))
            }}
          >
            Copy to my library
          </button>
        )}
        {kept && !kept.removedAt && (
          <button
            className="link-button"
            onClick={() => void removeSharedDeck(token).then(() => navigate('/drill'))}
          >
            Remove from my list
          </button>
        )}
      </div>
      {copied && (
        <p className="small" role="status">
          Copied to your library as the deck <strong>{copied.deck.name}</strong>:{' '}
          {words(copied.added)} added
          {copied.existing > 0 && `, ${copied.existing} you already had`}.{' '}
          <Link to="/library">Open the Library</Link>
        </p>
      )}
      {error && (
        <p className="warn-text small" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        Read-only: you see the owner's changes when you open it again. It's kept under{' '}
        <em>Shared with me</em> in the deck menus of Learn, Drill and Stats. Copy it to change it or
        add your own words.
      </p>

      <ol className="shared-deck-words">
        {cards.map((c) => (
          <li key={c.id}>
            <span className="hanzi">{hanziText(c, settings.script)}</span>{' '}
            <span className="muted">{pinyinFor(c, settings.variant)}</span> <span>{c.meaning}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
