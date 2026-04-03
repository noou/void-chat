import { useState, useEffect, useRef, useCallback } from 'react'
import { io } from 'socket.io-client'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001'

// Состояния: 'lobby', 'searching', 'chat', 'ended'
function App() {
  const [appState, setAppState] = useState('lobby')
  const [socket, setSocket] = useState(null)
  const [stats, setStats] = useState({ online: 0, searching: 0 })
  const [messages, setMessages] = useState([])
  const [inputText, setInputText] = useState('')
  const [sessionId, setSessionId] = useState(null)
  const [partnerId, setPartnerId] = useState(null)
  const [endReason, setEndReason] = useState('')
  
  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)

  // Подключение к серверу
  useEffect(() => {
    const newSocket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
    })

    newSocket.on('connect', () => {
      console.log('Подключено к серверу:', newSocket.id)
    })

    newSocket.on('stats:update', (data) => {
      setStats(data)
    })

    newSocket.on('search:waiting', () => {
      setAppState('searching')
    })

    newSocket.on('search:found', ({ sessionId }) => {
      setSessionId(sessionId)
      setMessages([])
      setAppState('chat')
    })

    newSocket.on('search:cancelled', () => {
      setAppState('lobby')
    })

    newSocket.on('message:received', (message) => {
      setMessages(prev => [...prev, message])
    })

    newSocket.on('session:ended', ({ reason }) => {
      setEndReason(reason === 'partner_disconnected' ? 'Собеседник отключился' : 'Сессия завершена')
      setAppState('ended')
    })

    newSocket.on('disconnect', () => {
      console.log('Отключено from сервера')
    })

    setSocket(newSocket)

    return () => {
      newSocket.close()
    }
  }, [])

  // Автопрокрутка вниз
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Фокус на input при переходе в чат
  useEffect(() => {
    if (appState === 'chat' && inputRef.current) {
      inputRef.current.focus()
    }
  }, [appState])

  // Начало поиска
  const startSearch = useCallback(() => {
    if (socket) {
      socket.emit('search:start')
    }
  }, [socket])

  // Отмена поиска
  const cancelSearch = useCallback(() => {
    if (socket) {
      socket.emit('search:cancel')
      setAppState('lobby')
    }
  }, [socket])

  // Отправка сообщения
  const sendMessage = useCallback((e) => {
    e.preventDefault()
    if (!inputText.trim() || !socket || appState !== 'chat') return

    socket.emit('message:send', { text: inputText.trim() })
    setInputText('')
  }, [inputText, socket, appState])

  // Прерывание сессии
  const endSession = useCallback(() => {
    if (socket) {
      socket.emit('session:end')
      setAppState('lobby')
      setMessages([])
      setSessionId(null)
      setPartnerId(null)
    }
  }, [socket])

  // Добавить в ЧС и прервать
  const blockAndEnd = useCallback(() => {
    if (socket && partnerId) {
      socket.emit('blacklist:add', { partnerId })
      socket.emit('session:end')
    }
    setAppState('lobby')
    setMessages([])
    setSessionId(null)
    setPartnerId(null)
  }, [socket, partnerId])

  // Возврат в лобби из экрана завершения
  const goToLobby = useCallback(() => {
    setAppState('lobby')
    setMessages([])
    setSessionId(null)
    setPartnerId(null)
    setEndReason('')
  }, [])

  return (
    <div className="min-h-screen bg-black text-gray-300 font-mono flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-900 px-6 py-4 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 bg-blue-600 rounded-full animate-pulse"></div>
          <h1 className="text-xl font-semibold tracking-wider text-white">VOID</h1>
        </div>
        <div className="text-xs text-gray-600 flex gap-6">
          <span>В сети: <span className="text-gray-400">{stats.online}</span></span>
          <span>В поиске: <span className="text-gray-400">{stats.searching}</span></span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* LOBBY */}
        {appState === 'lobby' && (
          <div className="flex-1 flex flex-col items-center justify-center p-8 animate-fade-in">
            <div className="text-center max-w-md">
              <div className="mb-8">
                <svg className="w-24 h-24 mx-auto text-blue-600 opacity-80" viewBox="0 0 100 100" fill="none">
                  <circle cx="50" cy="50" r="40" stroke="currentColor" strokeWidth="1" />
                  <circle cx="50" cy="50" r="25" stroke="currentColor" strokeWidth="0.5" opacity="0.5" />
                  <circle cx="50" cy="50" r="10" fill="currentColor" opacity="0.6" />
                </svg>
              </div>
              
              <h2 className="text-2xl font-semibold text-white mb-4 tracking-wide">
                АНОНИМНЫЙ ЧАТ
              </h2>
              
              <p className="text-gray-500 text-sm mb-12 leading-relaxed">
                Никаких имен. Никаких логов.<br />
                Только текст и пустота.
              </p>

              <button
                onClick={startSearch}
                className="pulse-glow px-12 py-4 bg-transparent border border-blue-600 text-blue-500 
                         text-lg font-medium tracking-wider hover:bg-blue-600 hover:text-white 
                         transition-all duration-300 rounded-none w-full max-w-xs"
              >
                [ НАЧАТЬ ПОИСК ]
              </button>
            </div>
          </div>
        )}

        {/* SEARCHING */}
        {appState === 'searching' && (
          <div className="flex-1 flex flex-col items-center justify-center p-8 animate-fade-in">
            <div className="text-center max-w-md">
              <div className="mb-8">
                <div className="w-24 h-24 mx-auto flex items-center justify-center">
                  <div className="w-16 h-16 border border-blue-600 rounded-full animate-ping opacity-30"></div>
                  <div className="w-8 h-8 border border-blue-600 rounded-full animate-pulse absolute"></div>
                </div>
              </div>

              <h2 className="text-2xl font-semibold text-white mb-4 tracking-wide">
                ПОИСК...
              </h2>

              <p className="text-gray-500 text-sm mb-12">
                Поиск анонимного собеседника
              </p>

              <button
                onClick={cancelSearch}
                className="px-12 py-4 bg-transparent border border-gray-700 text-gray-400 
                         text-lg font-medium tracking-wider hover:border-red-600 hover:text-red-500 
                         transition-all duration-300 rounded-none w-full max-w-xs"
              >
                [ ОТМЕНА ]
              </button>
            </div>
          </div>
        )}

        {/* CHAT */}
        {appState === 'chat' && (
          <div className="flex-1 flex flex-col animate-fade-in">
            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-gray-600 text-sm">
                  <span className="cursor-blink">_</span>
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.sender === socket?.id
                  return (
                    <div
                      key={msg.id}
                      className={`message-appear max-w-2xl ${isOwn ? 'ml-auto' : ''}`}
                    >
                      <div className={`text-xs mb-1 ${isOwn ? 'text-blue-600 text-right' : 'text-green-600'}`}>
                        {isOwn ? '> you' : '> stranger'}
                      </div>
                      <div className={`px-4 py-3 ${isOwn ? 'bg-gray-900/50' : 'bg-gray-900/30'} border-l ${isOwn ? 'border-blue-600' : 'border-green-600'}`}>
                        <p className="text-sm text-gray-200 break-words whitespace-pre-wrap">
                          {msg.text}
                        </p>
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <div className="border-t border-gray-900 p-4">
              <form onSubmit={sendMessage} className="flex gap-3 max-w-4xl mx-auto">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Введите сообщение..."
                  className="flex-1 bg-transparent border border-gray-800 px-4 py-3 text-sm 
                           text-gray-200 placeholder-gray-600 focus:border-blue-600 transition-colors rounded-none"
                  maxLength={1000}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="px-6 py-3 bg-blue-600 text-white text-sm font-medium 
                           disabled:bg-gray-800 disabled:text-gray-600 transition-colors rounded-none"
                >
                  →
                </button>
              </form>

              {/* Control Buttons */}
              <div className="flex gap-3 mt-3 max-w-4xl mx-auto">
                <button
                  onClick={endSession}
                  className="flex-1 px-4 py-2 border border-gray-800 text-gray-500 text-xs 
                           hover:border-red-600 hover:text-red-500 transition-colors rounded-none"
                >
                  [ ПРЕРВАТЬ ]
                </button>
                <button
                  onClick={blockAndEnd}
                  className="flex-1 px-4 py-2 border border-gray-800 text-gray-500 text-xs 
                           hover:border-red-600 hover:text-red-500 transition-colors rounded-none"
                >
                  [ В ЧС ]
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ENDED */}
        {appState === 'ended' && (
          <div className="flex-1 flex flex-col items-center justify-center p-8 animate-fade-in">
            <div className="text-center max-w-md">
              <div className="mb-8">
                <svg className="w-16 h-16 mx-auto text-gray-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>

              <h2 className="text-2xl font-semibold text-white mb-4 tracking-wide">
                СЕССИЯ ЗАВЕРШЕНА
              </h2>

              <p className="text-gray-500 text-sm mb-12">
                {endReason || 'Собеседник отключился'}
              </p>

              <button
                onClick={goToLobby}
                className="px-12 py-4 bg-transparent border border-gray-700 text-gray-400 
                         text-lg font-medium tracking-wider hover:border-blue-600 hover:text-blue-500 
                         transition-all duration-300 rounded-none w-full max-w-xs"
              >
                [ В ЛОББИ ]
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-900 px-6 py-3 text-center">
        <p className="text-xs text-gray-700">
          VOID v1.0 — Анонимность гарантирована
        </p>
      </footer>
    </div>
  )
}

export default App