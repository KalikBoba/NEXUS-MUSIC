import { useEffect, useState } from 'react'
import './styles/app.css'
import { autoLogin, logout, toolsState } from './api/music'
import LoginScreen from './components/LoginScreen'
import MusicApp from './components/MusicApp'

function App() {
  const [authChecked, setAuthChecked] = useState(false)
  const [user, setUser] = useState('')
  const [tools, setTools] = useState({ ready: false, message: 'проверка инструментов...' })

  useEffect(() => {
    let alive = true
    autoLogin()
      .then(u => {
        if (!alive) return
        setUser(u || '')
        setAuthChecked(true)
      })
      .catch(() => {
        if (!alive) return
        setUser('')
        setAuthChecked(true)
      })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    const poll = async () => {
      const s = await toolsState()
      if (!alive) return
      setTools(s)
      if (!s.ready) timer = window.setTimeout(poll, 700)
    }
    void poll()
    return () => {
      alive = false
      if (timer) window.clearTimeout(timer)
    }
  }, [])

  if (!authChecked) {
    return (
      <div className="auth">
        <div className="auth-box">
          <div className="auth-note">Загрузка...</div>
        </div>
      </div>
    )
  }

  if (!user) {
    return <LoginScreen onSuccess={u => setUser(u)} />
  }

  const handleLogout = async () => {
    await logout()
    setUser('')
  }

  return (
    <MusicApp
      user={user}
      toolsReady={tools.ready}
      toolsMessage={tools.message}
      onLogout={handleLogout}
    />
  )
}

export default App
