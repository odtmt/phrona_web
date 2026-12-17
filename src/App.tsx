import { Analytics } from '@vercel/analytics/react'
import './App.css'

function App() {
  return (
    <>
      <div className="app">
        <h1>Phrona Web</h1>
        <p>Welcome to Phrona Web - powered by Vite + React</p>
      </div>
      <Analytics />
    </>
  )
}

export default App
