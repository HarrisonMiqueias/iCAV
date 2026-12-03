import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import './devtools'

/**
 * Sem <React.StrictMode> de propósito:
 * em desenvolvimento o StrictMode monta/desmonta efeitos duas vezes, o que
 * duplica conexões de socket e listeners e atrapalha a cena 3D.
 */
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<App />)
