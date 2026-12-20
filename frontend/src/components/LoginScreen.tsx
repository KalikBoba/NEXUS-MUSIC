import { useEffect, useState, type FormEvent } from 'react'
import { authStatus, login as doLogin, register as doRegister } from '../api/music'
import { errMsg } from '../lib/format'
import Reel from './Reel'

type Props = {
  onSuccess: (user: string) => void
}

export default function LoginScreen({ onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register' | null>(null)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    authStatus().then(s => {
      if (alive) setMode(s.registered ? 'login' : 'register')
    })
    return () => {
      alive = false
    }
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!mode) return
    setError('')
    const name = login.trim()

    if (mode === 'register') {
      if (name.length < 2) {
        setError('Логин должен быть не короче 2 символов')
        return
      }
      if (password.length < 6) {
        setError('Пароль должен быть не короче 6 символов')
        return
      }
      if (password !== confirm) {
        setError('Пароли не совпадают')
        return
      }
    }

    setLoading(true)
    try {
      if (mode === 'register') {
        const created = await doRegister(name, password)
        onSuccess(created)
      } else {
        const ok = await doLogin(name, password)
        if (ok) onSuccess(name)
        else setError('Неверный логин или пароль')
      }
    } catch (err) {
      setError(errMsg(err) || 'Ошибка входа')
    } finally {
      setLoading(false)
    }
  }

  if (!mode) {
    return (
      <div className="auth">
        <div className="auth-box">
          <div className="auth-note">Загрузка...</div>
        </div>
      </div>
    )
  }

  const isRegister = mode === 'register'

  return (
    <div className="auth">
      <aside className="auth-side">
        <div className="auth-reel"><Reel size={40} /></div>
        <div className="auth-word">
          Nexus
          <small>Музыка с YouTube.<br />Аккаунт и кэш хранятся только на этом компьютере.</small>
        </div>
      </aside>
      <form className="auth-box" onSubmit={submit}>
        <div className="auth-h">{isRegister ? 'Регистрация' : 'Вход'}</div>
        <div className="auth-note">
          {isRegister
            ? 'Придумайте логин от 2 символов и пароль от 6.'
            : 'Введите логин и пароль.'}
        </div>

        <input
          className="input"
          placeholder="логин"
          value={login}
          onChange={e => setLogin(e.target.value)}
          autoFocus
          autoComplete="username"
        />
        <input
          className="input"
          placeholder="пароль"
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          autoComplete={isRegister ? 'new-password' : 'current-password'}
        />
        {isRegister && (
          <input
            className="input"
            placeholder="пароль ещё раз"
            type="password"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
        )}

        {error && <div className="err">{error}</div>}

        <button className="btn" disabled={loading}>
          {loading ? 'Подождите...' : isRegister ? 'Создать аккаунт' : 'Войти'}
        </button>
      </form>
    </div>
  )
}
