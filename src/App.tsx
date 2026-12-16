import { NavLink, Navigate, Route, Routes } from 'react-router'
import DrillPage from './pages/DrillPage.tsx'
import LibraryPage from './pages/LibraryPage.tsx'
import SpeechTestPage from './pages/SpeechTestPage.tsx'
import StatsPage from './pages/StatsPage.tsx'

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <span className="brand">SinoFlash 字</span>
        <nav>
          <NavLink to="/drill">Drill</NavLink>
          <NavLink to="/library">Library</NavLink>
          <NavLink to="/stats">Stats</NavLink>
          <NavLink to="/speech-test">Speech test</NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/drill" replace />} />
          <Route path="/drill" element={<DrillPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/speech-test" element={<SpeechTestPage />} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  )
}
