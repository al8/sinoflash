import { NavLink, Navigate, Route, Routes } from 'react-router'
import SyncBanner from './components/SyncBanner.tsx'
import ThemeToggle from './components/ThemeToggle.tsx'
import DrillPage from './pages/DrillPage.tsx'
import LearnPage from './pages/LearnPage.tsx'
import LibraryPage from './pages/LibraryPage.tsx'
import SettingsPage from './pages/SettingsPage.tsx'
import SharedDeckPage from './pages/SharedDeckPage.tsx'
import SpeechTestPage from './pages/SpeechTestPage.tsx'
import StatsPage from './pages/StatsPage.tsx'

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <span className="brand">
          <span className="brand-name">SinoFlash </span>字
        </span>
        <div className="header-end">
          <nav>
            <NavLink to="/drill">Drill</NavLink>
            <NavLink to="/learn">Learn</NavLink>
            <NavLink to="/library">Library</NavLink>
            <NavLink to="/stats">Stats</NavLink>
            <NavLink to="/settings">Settings</NavLink>
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <SyncBanner />
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/drill" replace />} />
          <Route path="/drill" element={<DrillPage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/d/:token" element={<SharedDeckPage />} />
          <Route path="/settings/speech-test" element={<SpeechTestPage />} />
          <Route path="/speech-test" element={<Navigate to="/settings/speech-test" replace />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  )
}
