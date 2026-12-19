import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { accountHint, useSyncStatus } from '../cloud/syncState.ts'

/**
 * Starts syncing when the app opens with someone signed in (the sync engine and sign-in
 * library load only then), and shows a banner when sync needs an answer in Settings.
 */
export default function SyncBanner() {
  const status = useSyncStatus()
  const { pathname } = useLocation()
  useEffect(() => {
    if (accountHint()) void import('../cloud/sync.ts').then((m) => m.startSync())
  }, [])
  if (status.state !== 'ask' || pathname.startsWith('/settings')) return null
  return (
    <div className="sync-banner" role="status">
      Sync is ready: choose what to do with this device's words in{' '}
      <Link to="/settings">Settings → Account</Link>.
    </div>
  )
}
