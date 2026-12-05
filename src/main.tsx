import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './fonts.css'
import './fontLoader'
import './reveal'
import { applyCachedAppearance } from './appearance'

// Мгновенно применяет последний сохранённый вид, пока каталог ещё грузится с сервера.
applyCachedAppearance()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>
)