import { useEffect, useRef, useState, useCallback } from 'react'
import './index.css'
import SignBook from './SignBook'
import hearMeLogo from './assets/hero.png'
import { useAuth } from './AuthContext'
import AuthPage from './AuthPage'

// ── Types ─────────────────────────────────────────────────────────────────────
interface Detection  { letter: string; arabic: string; confidence: number; folder?: string }
interface ChatMessage{ role: 'user' | 'assistant'; text: string; signs?: string[] }
interface HistoryEntry { id: number; letters: string; word: string; time: Date }
type Page = 'home' | 'app' | 'history' | 'chat' | 'about' | 'data'

export default function App() {
  const { user, logout } = useAuth()
  const [showAuth, setShowAuth] = useState(false)
  const videoRef   = useRef<HTMLVideoElement>(null)
  const canvasRef  = useRef<HTMLCanvasElement>(null)
  const frameTimer = useRef<number>(0)
  const wsRef      = useRef<WebSocket | null>(null)

  // ── Page routing ──────────────────────────────────────────────────────────
  const [page, setPage] = useState<Page>('home')
  const pageRef = useRef<Page>('home')
  useEffect(() => { pageRef.current = page }, [page])

  // ── Controls ──────────────────────────────────────────────────────────────
  const [camOn,       setCamOn]       = useState(false)
  const [subtitlesOn, setSubtitlesOn] = useState(true)
  const [ttsOn,       setTtsOn]       = useState(false)

  // ── Detection state ────────────────────────────────────────────────────────
  const [detection,   setDetection]   = useState<Detection | null>(null)
  const [letterBuf,   setLetterBuf]   = useState<string[]>([])
  const [, setSuggestion] = useState<string>('')
  const [wordBuf,     setWordBuf]     = useState<string[]>([])
  const [sentence,    setSentence]    = useState<string>('')

  // ── Chat state ─────────────────────────────────────────────────────────────
  const [chatOpen,    setChatOpen]    = useState(false)
  const [chatInput,   setChatInput]   = useState('')
  const [messages,    setMessages]    = useState<ChatMessage[]>([
    { role: 'assistant', text: "Hi! I'm your LSM sign language assistant. Ask me anything about Moroccan signs." }
  ])
  const [chatLoading, setChatLoading] = useState(false)

  // ── UI state ───────────────────────────────────────────────────────────────
  const [camError, setCamError]   = useState<string | null>(null)
  const [bookOpen, setBookOpen]   = useState(false)
  const [lsmOpen,  setLsmOpen]    = useState(false)
  const [signWords, setSignWords] = useState<number[][]>([])   // saved word sequences
  const [wordWidget, setWordWidget] = useState(false)           // floating widget visible

  // ── History log ────────────────────────────────────────────────────────────
  const [historyLog, setHistoryLog] = useState<HistoryEntry[]>([])
  const historyIdRef = useRef(0)

  // ── Pipeline 1: Camera ─────────────────────────────────────────────────────
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    if (!camOn) { wsRef.current?.close(); return }
    let stream: MediaStream
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720 } })
      .then(s => {
        stream = s
        streamRef.current = s
        if (videoRef.current) videoRef.current.srcObject = s
        setCamError(null)
      })
      .catch(() => setCamError('Camera access denied. Please allow camera access and reload.'))
    return () => { stream?.getTracks().forEach(t => t.stop()); streamRef.current = null }
  }, [camOn])

  // Kill camera on tab close / refresh so the light turns off immediately
  useEffect(() => {
    const kill = () => streamRef.current?.getTracks().forEach(t => t.stop())
    window.addEventListener('beforeunload', kill)
    return () => window.removeEventListener('beforeunload', kill)
  }, [])

  // ── Detection refs ─────────────────────────────────────────────────────────
  const spaceTimerRef    = useRef<number>(0)
  const lastLetterRef    = useRef<string>('')
  const lastLetterCount  = useRef<number>(0)
  const pendingLetters   = useRef<string[]>([])
  const letterLocked     = useRef<boolean>(false)
  const awaitingResponse = useRef<boolean>(false)
  const noHandStreak     = useRef<number>(0)
  const stableDetection  = useRef<Detection | null>(null)

  const ACCEPT_MIN    = 0.70
  const STABLE_FRAMES = 5

  // ── WebSocket ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!camOn) return
    const socket = new WebSocket(`ws://localhost:3001/ws/camera`)
    wsRef.current = socket

    socket.onopen  = () => { awaitingResponse.current = false }
    socket.onclose = () => { awaitingResponse.current = false }
    socket.onerror = () => { awaitingResponse.current = false }

    socket.onmessage = (e) => {
      awaitingResponse.current = false
      const msg = JSON.parse(e.data)
      if (msg.type !== 'detection') return

      const conf    = msg.result?.confidence ?? 0
      const letter  = msg.result?.letter ?? ''
      const isSpace = msg.result?.is_space === true

      if (isSpace) {
        if (pendingLetters.current.length > 0) {
          clearTimeout(spaceTimerRef.current)
          spaceTimerRef.current = 0
          const letters = pendingLetters.current.join('')
          triggerWordCommit(letters)
          pendingLetters.current = []
          setLetterBuf([])
        }
        setDetection({ letter: 'SPACE', arabic: '———', confidence: 1 })
        lastLetterRef.current   = ''
        lastLetterCount.current = 0
        letterLocked.current    = false
        return
      }

      // No hand detected — clear everything after 2 consecutive misses
      if (!msg.result || !letter) {
        noHandStreak.current += 1
        if (noHandStreak.current < 2) return
        stableDetection.current = null
        setDetection(null)
        lastLetterRef.current   = ''
        lastLetterCount.current = 0
        letterLocked.current    = false
        noHandStreak.current    = 0
        if (pendingLetters.current.length > 0) {
          const letters = pendingLetters.current.join('')
          triggerWordCommit(letters)
          pendingLetters.current = []
          setLetterBuf([])
        }
        return
      }

      noHandStreak.current = 0
      if (spaceTimerRef.current) {
        clearTimeout(spaceTimerRef.current)
        spaceTimerRef.current = 0
      }

      // Under 70% — keep showing last stable prediction, don't update anything
      if (conf < ACCEPT_MIN) {
        if (stableDetection.current) setDetection(stableDetection.current)
        return
      }

      // Confidence OK — update display and run voting
      setDetection(msg.result)

      if (letter !== lastLetterRef.current) {
        lastLetterRef.current   = letter
        lastLetterCount.current = 1
        letterLocked.current    = false
        return
      }

      if (letterLocked.current) return

      lastLetterCount.current += 1
      if (lastLetterCount.current < STABLE_FRAMES) return

      // Stable prediction committed
      stableDetection.current = msg.result
      letterLocked.current    = true
      lastLetterCount.current = 0
      setLetterBuf(prev => {
        const next = [...prev, letter].slice(-12)
        pendingLetters.current = next
        return next
      })
    }

    return () => { socket.close() }
  }, [camOn])

  // ── Frame sender ───────────────────────────────────────────────────────────
  const sendFrame = useCallback(() => {
    if (pageRef.current !== 'app') return   // don't send when user isn't on App page
    const video  = videoRef.current
    const canvas = canvasRef.current
    const socket = wsRef.current
    if (!video || !canvas || video.readyState < 2 || socket?.readyState !== 1) return
    if (awaitingResponse.current) return
    awaitingResponse.current = true
    const ctx = canvas.getContext('2d')!
    canvas.width = 640; canvas.height = 480
    ctx.drawImage(video, 0, 0, 640, 480)
    canvas.toBlob(blob => {
      if (!blob || wsRef.current?.readyState !== 1) {
        awaitingResponse.current = false; return
      }
      blob.arrayBuffer().then(buf => {
        if (wsRef.current?.readyState === 1) wsRef.current.send(buf)
        else awaitingResponse.current = false
      })
    }, 'image/jpeg', 0.85)
  }, [])

  useEffect(() => {
    if (!camOn) return
    frameTimer.current = window.setInterval(sendFrame, 60)
    return () => clearInterval(frameTimer.current)
  }, [camOn, sendFrame])

  // ── Letters → Word ─────────────────────────────────────────────────────────
  const triggerWordCommit = async (letters: string) => {
    if (!letters || letters.length < 1) return
    try {
      const res  = await fetch('/api/letters/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body:   JSON.stringify({ letters }),
      })
      const data = await res.json()
      const word = data.word ?? letters
      if (word) commitWord(word, letters)
    } catch {
      commitWord(letters, letters)
    }
  }

  // ── Commit word → sentence correction ─────────────────────────────────────
  const commitWord = async (word: string, rawLetters?: string) => {
    if (!word) return
    const next = [...wordBuf, word]
    setWordBuf(next)
    setLetterBuf([])
    setSuggestion('')

    // Log to history
    setHistoryLog(prev => [{
      id: ++historyIdRef.current,
      letters: rawLetters ?? word,
      word,
      time: new Date(),
    }, ...prev])

    if (next.length < 2) { setSentence(next.join(' ')); return }
    try {
      const res  = await fetch('/api/letters/fix-sentence', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body:   JSON.stringify({ words: next }),
      })
      const data = await res.json()
      setSentence(data.sentence ?? next.join(' '))
    } catch {
      setSentence(next.join(' '))
    }
  }

  // ── Voice output ────────────────────────────────────────────────────────────
  const spokenRef = useRef<string>('')
  useEffect(() => {
    if (!ttsOn || !sentence || sentence === spokenRef.current) return
    spokenRef.current = sentence
    speechSynthesis.cancel()
    const utt  = new SpeechSynthesisUtterance(sentence)
    utt.lang   = 'ar-MA'; utt.rate = 0.85; utt.pitch = 1
    const ar = speechSynthesis.getVoices().find(v => v.lang.startsWith('ar'))
    if (ar) utt.voice = ar
    speechSynthesis.speak(utt)
  }, [sentence, ttsOn])

  // ── Chat ────────────────────────────────────────────────────────────────────
  const sendChat = async () => {
    if (!chatInput.trim() || chatLoading) return
    const userMsg: ChatMessage = { role: 'user', text: chatInput }
    setMessages(prev => [...prev, userMsg])
    setChatInput('')
    setChatLoading(true)
    try {
      const res  = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body:   JSON.stringify({ message: chatInput, history: messages }),
      })
      const data = await res.json()
      setMessages(prev => [...prev, { role: 'assistant', text: data.reply, signs: data.signs ?? [] }])
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', text: 'Connection error — is the server running?' }])
    } finally {
      setChatLoading(false)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', fontFamily: 'Inter,sans-serif', color: '#191c1e', overflow: 'hidden' }}>

      {/* Global fixed background — truly outside any scroll context, no repaint */}
      <div style={{ position: 'fixed', inset: 0, zIndex: -1, backgroundImage: 'url(/img-building.jpg)', backgroundSize: 'cover', backgroundPosition: 'center' }} />

      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <header style={{ background: '#fff', borderBottom: '1px solid #e2e4e8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 40px', height: 64, flexShrink: 0, zIndex: 40, boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => setPage('home')}>
          <img src={hearMeLogo} alt="Hear Me" style={{ width: 38, height: 38, objectFit: 'contain', borderRadius: 10 }} />
          <span style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 22, fontWeight: 700, color: '#000a3f' }}>Hear Me</span>
        </div>
        <nav style={{ display: 'flex', gap: 4 }}>
          {(['Home', 'History', 'Chat', 'About', 'Data'] as const).map(n => {
            const key = n.toLowerCase() as Page
            const active = page === key
            return (
              <button key={n} onClick={() => setPage(key)} style={{
                background: active ? '#f0f2f5' : 'transparent',
                border: 'none', cursor: 'pointer',
                color: active ? '#000a3f' : '#6b6e7a',
                borderRadius: 10, padding: '8px 18px', fontSize: 14, fontWeight: active ? 700 : 500,
                fontFamily: 'inherit', transition: 'all 0.15s',
                borderBottom: active ? '2px solid #000a3f' : '2px solid transparent',
              }}>{n}</button>
            )
          })}
        </nav>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button onClick={() => setLsmOpen(o => !o)} style={{ background: lsmOpen ? '#000a3f' : 'rgba(0,10,63,0.07)', color: lsmOpen ? '#fff' : '#000a3f', borderRadius: 999, padding: '8px 20px', fontSize: 13, fontWeight: 600, border: '1.5px solid #c5c5d3', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>menu_book</span>
            {lsmOpen ? 'Close Guide' : 'Sign Guide'}
          </button>
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button onClick={() => setPage('app')} style={{ background: '#000a3f', color: '#fff', borderRadius: 999, padding: '8px 22px', fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
                Open App
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 8, borderLeft: '1px solid #e2e4e8' }}>
                <span style={{ fontSize: 12, color: '#6b6e7a', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</span>
                <button onClick={logout} title="Sign out" style={{ background: 'none', border: '1px solid #e2e4e8', borderRadius: 8, padding: '6px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#6b6e7a' }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>logout</span>
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setShowAuth(true)} style={{ background: '#000a3f', color: '#fff', borderRadius: 999, padding: '8px 24px', fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
              Get Started
            </button>
          )}
        </div>
      </header>

      {/* Auth overlay — shown when not logged in and user clicks Get Started */}
      {showAuth && !user && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
          <AuthPage onClose={() => setShowAuth(false)} />
        </div>
      )}
      {/* If auth just completed, close overlay */}
      {showAuth && user && (() => { setShowAuth(false); setPage('app'); return null })()}

      {bookOpen && <SignBook onClose={() => setBookOpen(false)} />}
      {lsmOpen && (
        <SignGuideModal
          onClose={() => setLsmOpen(false)}
          onReturnToApp={(words) => {
            setSignWords(words)
            setWordWidget(true)
            setLsmOpen(false)
          }}
        />
      )}
      {wordWidget && signWords.length > 0 && (
        <SignWordWidget words={signWords} onClose={() => setWordWidget(false)} />
      )}

      {/* ── Page: Home ──────────────────────────────────────────────────── */}
      {page === 'home' && <HomePage onLaunch={() => user ? setPage('app') : setShowAuth(true)} />}

      {/* ── Page: App — requires auth ─────────────────────────────────── */}
      {page === 'app' && !user && (() => { setShowAuth(true); setPage('home'); return null })()}
      {page === 'app' && user && (
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden', background: '#eef0f3' }}>

          {/* Sidebar */}
          <aside style={{ width: 360, flexShrink: 0, borderRight: '1px solid #c5c5d3', background: '#f2f4f6', padding: '20px 18px', display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>

            {/* Detection result */}
            <div style={{ borderRadius: 18, border: `1.5px solid ${detection ? '#4da8ff' : '#e6e8ea'}`, background: '#fff', padding: '16px 16px 14px', boxShadow: detection ? '0 4px 20px rgba(77,168,255,0.15)' : '0 2px 8px rgba(0,0,0,0.04)', transition: 'all 0.3s' }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#757683', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 12px' }}>Detected Sign</p>
              <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', background: detection ? 'linear-gradient(135deg,#000a3f,#0061a3)' : '#f2f4f6', borderRadius: 14, padding: '14px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 80, transition: 'all 0.3s' }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: detection ? 'rgba(255,255,255,0.5)' : '#c5c5d3', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 4px', whiteSpace: 'nowrap' }}>Arabic</p>
                  <span style={{ fontSize: 42, lineHeight: 1, color: detection ? '#fff' : '#c5c5d3', fontFamily: 'Arial, sans-serif', direction: 'rtl', display: 'block', textAlign: 'center', width: '100%', overflow: 'hidden' }}>
                    {detection ? detection.arabic : '—'}
                  </span>
                </div>
                <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', background: '#f7f9fb', border: '1px solid #e6e8ea', borderRadius: 14, padding: '14px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 80 }}>
                  <p style={{ fontSize: 9, fontWeight: 700, color: '#757683', letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 4px', whiteSpace: 'nowrap' }}>Letter</p>
                  <span style={{ fontSize: 22, fontWeight: 800, color: detection ? '#000a3f' : '#c5c5d3', fontFamily: 'Montserrat,sans-serif', display: 'block', textAlign: 'center', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {detection ? detection.letter : '—'}
                  </span>
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: '#757683', letterSpacing: '0.04em', textTransform: 'uppercase' }}>Confidence</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: detection ? '#0061a3' : '#c5c5d3' }}>{detection ? `${(detection.confidence * 100).toFixed(1)}%` : '—'}</span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: '#eceef0', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#4da8ff,#0061a3)', width: `${detection ? detection.confidence * 100 : 0}%`, transition: 'width 0.4s ease' }} />
                </div>
              </div>
              {detection?.folder && <p style={{ fontSize: 10, color: '#757683', margin: '6px 0 0', textAlign: 'center', fontFamily: 'monospace' }}>class {detection.folder}</p>}
              {!detection && <p style={{ fontSize: 12, color: '#c5c5d3', textAlign: 'center', marginTop: 10, marginBottom: 0 }}>Show your hand to the camera</p>}
            </div>

            {/* Controls */}
            <div className="glass-panel" style={{ padding: '18px 16px', borderRadius: 18, border: '1px solid rgba(77,168,255,0.25)', boxShadow: '0 2px 12px rgba(0,10,63,0.06)' }}>
              <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 16, fontWeight: 700, color: '#000a3f', marginBottom: 12, letterSpacing: '-0.01em' }}>Controls</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <ToggleCard icon="videocam" badge="AI" label="Sign Recognition" sub="Camera + hand detection" checked={camOn} onChange={setCamOn} active={camOn} />
                <ToggleCard icon="subtitles" label="Subtitles" sub="Word overlay on video" checked={subtitlesOn} onChange={setSubtitlesOn} active={subtitlesOn} />
                <ToggleCard icon="volume_up" label="Voice Output" sub="Speak detected word aloud" checked={ttsOn} onChange={v => { setTtsOn(v); if (!v) speechSynthesis.cancel() }} />
              </div>
            </div>

            {/* Letter buffer */}
            <div style={{ padding: '16px', borderRadius: 18, border: '1px solid #c5c5d3', background: '#fff', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
              <p style={{ fontSize: 10, fontWeight: 700, color: '#757683', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 10px' }}>Signing Letters</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minHeight: 36, alignContent: 'flex-start' }}>
                {letterBuf.length === 0
                  ? <span style={{ color: '#c5c5d3', fontSize: 13, lineHeight: '36px' }}>Start signing…</span>
                  : letterBuf.map((l, i) => (
                    <span key={i} style={{ background: '#001a72', color: '#fff', borderRadius: 8, padding: '5px 12px', fontSize: 14, fontWeight: 700, flexShrink: 0, lineHeight: 1.2 }}>{l}</span>
                  ))}
              </div>
              <p style={{ fontSize: 11, color: '#c5c5d3', marginTop: 10, marginBottom: 0, lineHeight: 1.4 }}>Remove hand → word committed instantly</p>
            </div>

            {/* Sentence */}
            {wordBuf.length > 0 && (
              <div style={{ padding: '16px', borderRadius: 18, border: '1.5px solid #000a3f', background: '#fff', boxShadow: '0 2px 10px rgba(0,10,63,0.08)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: '#000a3f', letterSpacing: '0.08em', textTransform: 'uppercase', margin: 0 }}>Sentence</p>
                  <button onClick={() => { setWordBuf([]); setSentence('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c5c5d3', display: 'flex', alignItems: 'center' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                  {wordBuf.map((w, i) => (
                    <span key={i} style={{ background: '#eceef0', color: '#000a3f', borderRadius: 8, padding: '4px 10px', fontSize: 13, fontWeight: 600, direction: 'rtl', fontFamily: 'Arial,sans-serif', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w}</span>
                  ))}
                </div>
                {sentence && (
                  <div style={{ paddingTop: 10, borderTop: '1px solid #eceef0' }}>
                    <p style={{ fontSize: 9, color: '#757683', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>LSM corrected</p>
                    <div style={{ maxHeight: 120, overflowY: 'auto', paddingRight: 4 }}>
                      <p style={{ fontSize: 15, fontWeight: 700, color: '#0061a3', direction: 'rtl', fontFamily: 'Arial,sans-serif', margin: 0, wordBreak: 'break-word', overflowWrap: 'break-word', lineHeight: 1.7 }}>{sentence}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* Camera + stats */}
          <main style={{ flex: 1, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ position: 'relative', borderRadius: 20, overflow: 'hidden', background: '#000a3f', aspectRatio: '16/9', minHeight: 320, boxShadow: '0 8px 32px rgba(0,0,0,0.2)' }}>
              {camOn && !camError ? (
                <video ref={videoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 1, transform: 'scaleX(-1)' }} />
              ) : (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 16 }}>{camError ?? 'Camera off'}</p>
                </div>
              )}
              <canvas ref={canvasRef} style={{ display: 'none' }} />
              <div style={{ position: 'absolute', top: 16, left: 16, pointerEvents: 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,10,63,0.65)', backdropFilter: 'blur(8px)', borderRadius: 10, padding: '6px 14px' }}>
                  <div className="pulse-dot" style={{ width: 8, height: 8, borderRadius: '50%', background: '#ba1a1a' }} />
                  <span style={{ color: '#fff', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em' }}>LIVE TRACKING</span>
                </div>
              </div>
              {subtitlesOn && sentence && (
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(8,8,8,0.86)', backdropFilter: 'blur(6px)', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <span style={{ color: '#fff', fontSize: 26, fontWeight: 500, letterSpacing: '0.02em', direction: 'rtl', fontFamily: 'Arial, sans-serif', textShadow: '0 1px 10px rgba(0,0,0,0.9)', lineHeight: 1.4 }}>{sentence}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16 }}>
              <StatCard icon="translate"  label="Letters"      value={letterBuf.length.toString()} />
              <StatCard icon="psychology" label="Words"        value={wordBuf.length.toString()} />
              <StatCard icon="volume_up"  label="Voice Output" value={ttsOn ? 'On' : 'Off'} />
            </div>
          </main>
        </div>
      )}

      {/* ── Page: History ────────────────────────────────────────────────── */}
      {page === 'history' && (
        <HistoryPage
          log={historyLog}
          wordBuf={wordBuf}
          sentence={sentence}
          onClear={() => { setHistoryLog([]); setWordBuf([]); setSentence('') }}
        />
      )}

      {/* ── Page: Chat ───────────────────────────────────────────────────── */}
      {page === 'chat' && (
        <FullChatPage
          messages={messages}
          chatInput={chatInput}
          setChatInput={setChatInput}
          sendChat={sendChat}
          chatLoading={chatLoading}
        />
      )}

      {/* ── Page: About ──────────────────────────────────────────────────── */}
      {page === 'about' && <AboutPage />}

      {/* ── Page: Data ───────────────────────────────────────────────────── */}
      {page === 'data' && <DataPage />}

      {/* ── Floating zone (App page only) ────────────────────────────────── */}
      {page === 'app' && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 50, display: 'flex', alignItems: 'flex-end', gap: 12 }}>


          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div style={{ position: 'relative' }}>
              <button onClick={() => setChatOpen(o => !o)} style={{ width: 56, height: 56, borderRadius: '50%', background: 'linear-gradient(135deg,#0061a3,#000a3f)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 20px rgba(0,10,63,0.4)' }}>
                <span className="material-symbols-outlined" style={{ color: '#fff', fontSize: 24 }}>chat</span>
              </button>

              {chatOpen && (
                <div style={{ position: 'absolute', bottom: 70, right: 0, width: 300, height: 380, borderRadius: 20, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 8px 40px rgba(0,0,0,0.18)', border: '1px solid #c5c5d3', background: '#fff' }}>
                  <div style={{ background: '#000a3f', color: '#fff', padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>smart_toy</span>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>Hear Me Chat</span>
                    </div>
                    <button onClick={() => setChatOpen(false)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
                    </button>
                  </div>
                  <div style={{ flex: 1, overflowY: 'auto', padding: 10, background: '#f7f9fb', display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {messages.map((m, i) => (
                      <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                        <div style={{ background: m.role === 'user' ? '#000a3f' : '#eceef0', color: m.role === 'user' ? '#fff' : '#191c1e', padding: '9px 13px', borderRadius: 14, fontSize: 13, maxWidth: '85%', borderBottomRightRadius: m.role === 'user' ? 4 : 14, borderBottomLeftRadius: m.role === 'assistant' ? 4 : 14 }}>{m.text}</div>
                        {m.role === 'assistant' && m.signs && m.signs.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                            {m.signs.map((name, si) => {
                              const entry = SIGN_LETTERS.find(s => s.letter.toLowerCase() === name.toLowerCase())
                              if (!entry) return null
                              return (
                                <div key={si} style={{ background: '#fff', border: '1px solid #e2e4e8', borderRadius: 10, overflow: 'hidden', width: 72 }}>
                                  <img src={entry.img} alt={entry.letter} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', display: 'block' }} />
                                  <div style={{ padding: '3px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: 9, fontWeight: 700, color: '#757683' }}>{entry.letter}</span>
                                    <span style={{ fontSize: 14, fontFamily: 'Arial,sans-serif', color: '#000a3f', fontWeight: 700 }}>{entry.arabic}</span>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                    {chatLoading && <div style={{ alignSelf: 'flex-start', background: '#eceef0', padding: '9px 13px', borderRadius: 14, fontSize: 13, color: '#454651' }}>Thinking…</div>}
                  </div>
                  <div style={{ padding: '8px 10px', borderTop: '1px solid #c5c5d3' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f2f4f6', borderRadius: 999, padding: '6px 12px' }}>
                      <input value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()} placeholder="Ask about a sign…" style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: '#191c1e' }} />
                      <button onClick={sendChat} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#000a3f', display: 'flex', alignItems: 'center' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>send</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button onClick={() => setLsmOpen(o => !o)} style={{ width: 56, height: 56, borderRadius: '50%', border: '2.5px solid #4da8ff', padding: 0, overflow: 'hidden', cursor: 'pointer', boxShadow: '0 4px 20px rgba(77,168,255,0.35)', background: '#000a3f' }}>
              <img src="/LSM.png" alt="LSM" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </button>
          </div>
        </div>
      )}

      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Inter:wght@400;500;600&display=swap" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" />
    </div>
  )
}

// ── Sign guide data ────────────────────────────────────────────────────────────
const SIGN_LETTERS = [
  { idx: 0,  letter: 'Alef',         arabic: 'ا',  img: '/signs/alef.jpg' },
  { idx: 1,  letter: 'Ba',           arabic: 'ب',  img: '/signs/ba.jpg' },
  { idx: 2,  letter: 'Ta',           arabic: 'ت',  img: '/signs/ta.jpg' },
  { idx: 3,  letter: 'Tha',          arabic: 'ث',  img: '/signs/tha.jpg' },
  { idx: 4,  letter: 'Jim',          arabic: 'ج',  img: '/signs/jim.jpg' },
  { idx: 5,  letter: 'Ha',           arabic: 'ح',  img: '/signs/ha.jpg' },
  { idx: 6,  letter: 'Kha',          arabic: 'خ',  img: '/signs/kha.jpg' },
  { idx: 7,  letter: 'Dal',          arabic: 'د',  img: '/signs/dal.jpg' },
  { idx: 8,  letter: 'Thal',         arabic: 'ذ',  img: '/signs/thal.jpg' },
  { idx: 9,  letter: 'Ra',           arabic: 'ر',  img: '/signs/ra.jpg' },
  { idx: 10, letter: 'Zay',          arabic: 'ز',  img: '/signs/zay.jpg' },
  { idx: 11, letter: 'Sin',          arabic: 'س',  img: '/signs/sin.jpg' },
  { idx: 12, letter: 'Shin',         arabic: 'ش',  img: '/signs/shin.jpg' },
  { idx: 13, letter: 'Sad',          arabic: 'ص',  img: '/signs/sad.jpg' },
  { idx: 14, letter: 'Dad',          arabic: 'ض',  img: '/signs/dad.jpg' },
  { idx: 15, letter: 'Ta2',          arabic: 'ط',  img: '/signs/ta2.jpg' },
  { idx: 16, letter: 'Dha',          arabic: 'ظ',  img: '/signs/dha.jpg' },
  { idx: 17, letter: 'Ain',          arabic: 'ع',  img: '/signs/ain.jpg' },
  { idx: 18, letter: 'Ghain',        arabic: 'غ',  img: '/signs/ghain.jpg' },
  { idx: 19, letter: 'Fa',           arabic: 'ف',  img: '/signs/fa.jpg' },
  { idx: 20, letter: 'Qaf',          arabic: 'ق',  img: '/signs/qaf.jpg' },
  { idx: 21, letter: 'Kaf',          arabic: 'ك',  img: '/signs/kaf.jpg' },
  { idx: 22, letter: 'Lam',          arabic: 'ل',  img: '/signs/lam.jpg' },
  { idx: 23, letter: 'Mim',          arabic: 'م',  img: '/signs/mim.jpg' },
  { idx: 24, letter: 'Nun',          arabic: 'ن',  img: '/signs/nun.jpg' },
  { idx: 25, letter: 'Ha2',          arabic: 'ه',  img: '/signs/ha2.jpg' },
  { idx: 26, letter: 'Waw',          arabic: 'و',  img: '/signs/waw.jpg' },
  { idx: 27, letter: 'Ya',           arabic: 'ي',  img: '/signs/ya.jpg' },
  { idx: 28, letter: 'Laa',          arabic: 'لا', img: '/signs/laa.jpg' },
  { idx: 29, letter: 'Ta Marbuta',   arabic: 'ة',  img: '/signs/tamarbouta.jpg' },
  { idx: 30, letter: 'Alef Maqsura', arabic: 'ى',  img: '/signs/al.jpg' },
]

function SignWordWidget({ words, onClose }: { words: number[][], onClose: () => void }) {
  const [idx, setIdx] = useState(0)
  const [pos, setPos]  = useState({ x: 24, y: window.innerHeight - 380 })
  const dragging = useRef(false)
  const dragStart = useRef({ mx: 0, my: 0, bx: 0, by: 0 })

  function onMouseDown(e: React.MouseEvent) {
    dragging.current = true
    dragStart.current = { mx: e.clientX, my: e.clientY, bx: pos.x, by: pos.y }
    e.preventDefault()
  }

  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!dragging.current) return
      const dx = e.clientX - dragStart.current.mx
      const dy = e.clientY - dragStart.current.my
      setPos({ x: dragStart.current.bx + dx, y: dragStart.current.by + dy })
    }
    function onUp() { dragging.current = false }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
  }, [])

  const word = words[idx] ?? []
  const arabicWord = word.map(i => SIGN_LETTERS[i]?.arabic ?? '').join('')

  return (
    <div style={{ position: 'fixed', left: pos.x, top: pos.y, zIndex: 150, background: '#000a3f',
      borderRadius: 20, boxShadow: '0 8px 40px rgba(0,0,0,0.55)', border: '1.5px solid rgba(77,168,255,0.35)',
      width: 480, userSelect: 'none' }}>

      {/* drag handle header */}
      <div onMouseDown={onMouseDown} style={{ padding: '12px 16px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.08)', cursor: 'grab' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="material-symbols-outlined" style={{ color: '#4da8ff', fontSize: 18 }}>drag_indicator</span>
          <span className="material-symbols-outlined" style={{ color: '#4da8ff', fontSize: 18 }}>sign_language</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', fontFamily: 'Montserrat,sans-serif' }}>Sign Words</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.45)' }}>{idx + 1} / {words.length}</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.45)', cursor: 'pointer', display: 'flex', padding: 0 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
          </button>
        </div>
      </div>

      {/* sign image strip */}
      <div style={{ padding: '14px 16px 10px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {word.map((signIdx, p) => (
          <div key={p} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <img src={SIGN_LETTERS[signIdx]?.img ?? ''} style={{ width: 68, height: 58, objectFit: 'cover', borderRadius: 10, border: '1.5px solid rgba(77,168,255,0.35)' }} />
            <span style={{ fontSize: 16, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#4da8ff', fontWeight: 700 }}>{SIGN_LETTERS[signIdx]?.arabic}</span>
          </div>
        ))}
      </div>

      {/* arabic word big */}
      <div style={{ margin: '0 16px 14px', background: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: '10px 18px', textAlign: 'right' }}>
        <span style={{ fontSize: 38, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#fff', fontWeight: 800, letterSpacing: 2 }}>{arabicWord}</span>
      </div>

      {/* navigation */}
      {words.length > 1 && (
        <div style={{ padding: '0 16px 14px', display: 'flex', gap: 10 }}>
          <button onClick={() => setIdx(i => Math.max(0, i - 1))} disabled={idx === 0}
            style={{ flex: 1, background: idx === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.13)', border: 'none',
              color: idx === 0 ? 'rgba(255,255,255,0.2)' : '#fff', borderRadius: 12, padding: '10px', cursor: idx === 0 ? 'default' : 'pointer',
              fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>‹</button>
          <button onClick={() => setIdx(i => Math.min(words.length - 1, i + 1))} disabled={idx === words.length - 1}
            style={{ flex: 1, background: idx === words.length - 1 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.13)', border: 'none',
              color: idx === words.length - 1 ? 'rgba(255,255,255,0.2)' : '#fff', borderRadius: 12, padding: '10px',
              cursor: idx === words.length - 1 ? 'default' : 'pointer', fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>›</button>
        </div>
      )}
    </div>
  )
}

function SignGuideModal({ onClose, onReturnToApp }: {
  onClose: () => void
  onReturnToApp: (words: number[][]) => void
}) {
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected]     = useState<number[]>([])
  const [savedWords, setSavedWords] = useState<number[][]>([])

  function toggleSign(idx: number) {
    setSelected(prev => [...prev, idx])
  }
  function removeFromWord(pos: number) {
    setSelected(prev => prev.filter((_, i) => i !== pos))
  }
  function saveWord() {
    if (selected.length === 0) return
    setSavedWords(prev => [...prev, [...selected]])
    setSelected([])
  }
  function clearAll() {
    setSelected([])
    setSavedWords([])
  }

  const arabicWord = (list: number[]) =>
    list.map(i => SIGN_LETTERS[i]?.arabic ?? '').join('')

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,4,24,0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '96vw', height: '94vh', background: '#fff', borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 80px rgba(0,0,0,0.5)' }}>

        {/* ── Header ── */}
        <div style={{ background: '#000a3f', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0, gap: 16 }}>
          <div>
            <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 18, fontWeight: 800, color: '#fff', margin: 0 }}>LSM Sign Reference Guide</h2>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', margin: '2px 0 0' }}>31 Moroccan Sign Language letters</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              onClick={() => { setSelectMode(s => !s); setSelected([]); setSavedWord(null) }}
              style={{ background: selectMode ? '#4da8ff' : 'rgba(255,255,255,0.1)', color: selectMode ? '#000a3f' : '#fff', border: 'none', borderRadius: 999, padding: '8px 20px', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{selectMode ? 'check_circle' : 'touch_app'}</span>
              {selectMode ? 'Select Mode ON' : 'Select Mode'}
            </button>
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
            </button>
          </div>
        </div>

        {/* ── Select mode word builder bar ── */}
        {selectMode && (
          <div style={{ background: '#f0f4ff', borderBottom: '1px solid #d0d8ff', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#0061a3', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Building word:</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1 }}>
              {selected.length === 0
                ? <span style={{ fontSize: 13, color: '#9a9daa', fontStyle: 'italic' }}>Tap signs below to add them…</span>
                : selected.map((idx, pos) => (
                  <div key={pos} onClick={() => removeFromWord(pos)} title="Click to remove" style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: '1.5px solid #4da8ff', borderRadius: 12, padding: '4px 10px', cursor: 'pointer' }}>
                    <img src={SIGN_LETTERS[idx]?.img ?? ''} style={{ width: 32, height: 28, objectFit: 'cover', borderRadius: 6 }} />
                    <span style={{ fontSize: 18, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#000a3f' }}>{SIGN_LETTERS[idx].arabic}</span>
                    <span className="material-symbols-outlined" style={{ fontSize: 14, color: '#c5c5d3' }}>close</span>
                  </div>
                ))
              }
            </div>
            {selected.length > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                <div style={{ background: '#000a3f', borderRadius: 12, padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontWeight: 600 }}>Word:</span>
                  <span style={{ fontSize: 22, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#4da8ff', fontWeight: 700 }}>{arabicWord(selected)}</span>
                </div>
                <button onClick={saveWord} style={{ background: '#0061a3', color: '#fff', border: 'none', borderRadius: 999, padding: '8px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Save word →</button>
                <button onClick={() => setSelected([])} style={{ background: 'transparent', color: '#757683', border: '1px solid #c5c5d3', borderRadius: 999, padding: '8px 14px', fontSize: 12, cursor: 'pointer' }}>Clear</button>
              </div>
            )}
          </div>
        )}

        {/* ── Saved words list ── */}
        {savedWords.length > 0 && (
          <div style={{ background: '#e8f0fe', borderBottom: '1px solid #c5d5f5', padding: '12px 24px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#0061a3', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {savedWords.length} word{savedWords.length > 1 ? 's' : ''} saved
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={clearAll} style={{ background: 'transparent', color: '#757683', border: '1px solid #c5c5d3', borderRadius: 999, padding: '5px 12px', fontSize: 11, cursor: 'pointer' }}>Clear all</button>
                <button
                  onClick={() => onReturnToApp(savedWords)}
                  style={{ background: '#000a3f', color: '#fff', border: 'none', borderRadius: 999, padding: '7px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_back</span>
                  Return to App
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {savedWords.map((w, wi) => (
                <div key={wi} style={{ background: '#fff', borderRadius: 14, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8, border: '1.5px solid #c5d5f5' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#9a9daa', minWidth: 20 }}>{wi + 1}/{savedWords.length}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {w.map((si, pi) => (
                      <img key={pi} src={SIGN_LETTERS[si]?.img ?? ''} style={{ width: 36, height: 30, objectFit: 'cover', borderRadius: 6 }} />
                    ))}
                  </div>
                  <span style={{ fontSize: 20, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#0061a3', fontWeight: 800 }}>{arabicWord(w)}</span>
                  <button onClick={() => setSavedWords(prev => prev.filter((_, i) => i !== wi))} style={{ background: 'none', border: 'none', color: '#c5c5d3', cursor: 'pointer', padding: 0, display: 'flex' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>close</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Body ── */}
        <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>

          {/* Signs grid — always shown; clickable only in select mode */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 20, background: '#f7f9fb' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 14 }}>
              {SIGN_LETTERS.map(s => {
                const count = selected.filter(i => i === s.idx).length
                return (
                  <div
                    key={s.idx}
                    onClick={() => selectMode && toggleSign(s.idx)}
                    style={{ borderRadius: 16, overflow: 'hidden', border: `2px solid ${count > 0 ? '#4da8ff' : '#e8eaed'}`, cursor: selectMode ? 'pointer' : 'default', background: '#fff', boxShadow: count > 0 ? '0 4px 16px rgba(77,168,255,0.25)' : '0 2px 8px rgba(0,0,0,0.05)', transition: 'all 0.15s', position: 'relative' }}
                  >
                    {count > 0 && (
                      <div style={{ position: 'absolute', top: 8, right: 8, zIndex: 2, background: '#4da8ff', color: '#000a3f', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800 }}>{count}</div>
                    )}
                    <img src={s.img} alt={s.letter} style={{ width: '100%', aspectRatio: '320/276', objectFit: 'cover', display: 'block' }} />
                    <div style={{ padding: '8px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#757683' }}>{s.letter}</span>
                      <span style={{ fontSize: 24, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#000a3f', fontWeight: 700 }}>{s.arabic}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Arabic letter legend — always visible */}
          <div style={{ width: 260, borderLeft: '1px solid #e8eaed', overflowY: 'auto', background: '#fff', padding: '16px 14px' }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#757683', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 12px' }}>Letters Index</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {SIGN_LETTERS.map(s => (
                <div
                  key={s.idx}
                  onClick={() => selectMode && toggleSign(s.idx)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderRadius: 10, background: selected.includes(s.idx) ? '#e8f0fe' : '#f7f9fb', border: `1px solid ${selected.includes(s.idx) ? '#4da8ff' : '#eceef0'}`, cursor: selectMode ? 'pointer' : 'default', transition: 'all 0.1s' }}
                >
                  <span style={{ width: 24, height: 24, borderRadius: 6, background: '#000a3f', color: '#4da8ff', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{String(s.idx + 1).padStart(2, '0')}</span>
                  <span style={{ fontSize: 22, lineHeight: 1, color: '#000a3f', fontFamily: 'Arial,sans-serif', direction: 'rtl', flexShrink: 0 }}>{s.arabic}</span>
                  <span style={{ fontSize: 11, color: '#454651', fontWeight: 600 }}>{s.letter}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Parallax spacer — shows the fixed building photo between sections ──────────
const ParallaxGap = () => (
  <div style={{ height: 180, background: 'rgba(0,8,40,0.88)' }} />
)

// ── Home Page ──────────────────────────────────────────────────────────────────
const MARQUEE_ITEMS = [
  'Sign Recognition', 'Real-time AI', '31 Arabic Signs', 'MediaPipe',
  'Custom ML Models', 'WebSocket Streaming', 'React · FastAPI',
  '96% Accuracy', 'Accessible Technology', 'Groq LLM', 'Sign Language AI',
]

function HomePage({ onLaunch }: { onLaunch: () => void }) {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>

      {/* ── HERO ─────────────────────────────────────────────────────── */}
      <section style={{ minHeight: 680, position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'absolute', inset: 0, backgroundImage: 'url(/img-hand.jpg)', backgroundSize: 'cover', backgroundPosition: 'center' }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(105deg, rgba(0,4,24,0.68) 0%, rgba(0,10,63,0.52) 50%, rgba(0,25,80,0.28) 100%)' }} />
        <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle, rgba(77,168,255,0.09) 1px, transparent 1px)', backgroundSize: '30px 30px' }} />

        <div style={{ position: 'relative', zIndex: 1, padding: '0 80px', display: 'flex', alignItems: 'center', gap: 60, width: '100%' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(77,168,255,0.12)', border: '1px solid rgba(77,168,255,0.25)', borderRadius: 999, padding: '6px 18px', marginBottom: 28 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#4da8ff', display: 'inline-block' }} />
              <span style={{ fontSize: 12, color: '#4da8ff', fontWeight: 700, letterSpacing: '0.06em' }}>AI-POWERED · REAL-TIME · SIGN LANGUAGE</span>
            </div>
            <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 58, fontWeight: 800, color: '#fff', lineHeight: 1.08, margin: '0 0 24px' }}>
              We Build AI That<br />
              <span style={{ color: '#4da8ff' }}>Understands Signs.</span>
            </h1>
            <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.55)', lineHeight: 1.8, margin: '0 0 40px', maxWidth: 500 }}>
              Hear Me is our AI-powered Moroccan Sign Language recognition platform — turning hand gestures into text in under 200ms. Built by a team of developers and ML engineers who believe technology should be accessible to everyone.
            </p>
            <div style={{ display: 'flex', gap: 14 }}>
              <button onClick={onLaunch} style={{ background: '#4da8ff', color: '#000a3f', borderRadius: 999, padding: '15px 36px', fontSize: 15, fontWeight: 800, border: 'none', cursor: 'pointer', boxShadow: '0 8px 32px rgba(77,168,255,0.4)' }}>
                Try It Live →
              </button>
              <button style={{ background: 'transparent', color: 'rgba(255,255,255,0.7)', borderRadius: 999, padding: '15px 30px', fontSize: 15, fontWeight: 600, border: '1.5px solid rgba(255,255,255,0.18)', cursor: 'pointer' }}>
                View Sign Guide
              </button>
            </div>
          </div>

          {/* floating stat cards */}
          <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {[
              { val: '96.17%', label: 'Model Accuracy' },
              { val: '31',     label: 'Sign Classes' },
              { val: '<200ms', label: 'Detection Speed' },
            ].map(s => (
              <div key={s.label} style={{ background: 'rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 18, padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 14, minWidth: 200 }}>
                <img src={hearMeLogo} alt="Hear Me" style={{ width: 36, height: 36, objectFit: 'contain', flexShrink: 0, filter: 'brightness(0) invert(1)', opacity: 0.85 }} />
                <div>
                  <p style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 22, fontWeight: 800, color: '#fff', margin: 0 }}>{s.val}</p>
                  <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', margin: 0, fontWeight: 600 }}>{s.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── MARQUEE ───────────────────────────────────────────────────── */}
      <div style={{ background: '#0061a3', padding: '13px 0', overflow: 'hidden' }}>
        <div className="marquee-track">
          {[...Array(2)].map((_, j) => (
            <div key={j} style={{ display: 'flex', alignItems: 'center' }}>
              {MARQUEE_ITEMS.map(item => (
                <span key={item} style={{ fontSize: 13, fontWeight: 700, color: '#fff', letterSpacing: '0.05em', padding: '0 28px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ color: '#a8d4ff', fontSize: 14 }}>✦</span> {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <ParallaxGap />

      {/* ── WHO WE ARE ───────────────────────────────────────────────── */}
      <section style={{ padding: '80px 80px', background: 'rgba(255,255,255,0.93)' }}>
        <div style={{ display: 'flex', gap: 64, alignItems: 'center' }}>

          {/* Photo collage */}
          <div style={{ flexShrink: 0, width: 460 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '230px 180px', gap: 12 }}>
              {/* big left — team working */}
              <div style={{ gridRow: 'span 2', borderRadius: 24, overflow: 'hidden', position: 'relative' }}>
                <img src="/img-team2.jpg" alt="Our team" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(to top, rgba(0,10,63,0.88) 0%, transparent 60%)', padding: '22px 18px 16px' }}>
                  <p style={{ color: '#fff', fontSize: 13, fontWeight: 700, margin: 0 }}>Our Team</p>
                  <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11, margin: '2px 0 0' }}>Developers · ML Engineers</p>
                </div>
              </div>
              {/* top right — planning */}
              <div style={{ borderRadius: 20, overflow: 'hidden' }}>
                <img src="/img-planning.jpg" alt="Planning" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </div>
              {/* bottom right — impact */}
              <div style={{ borderRadius: 20, overflow: 'hidden', position: 'relative' }}>
                <img src="/img-field.jpg" alt="Impact" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(to top, rgba(0,10,63,0.85) 0%, transparent 70%)', padding: '12px 14px 10px' }}>
                  <p style={{ color: '#fff', fontSize: 11, fontWeight: 700, margin: 0 }}>Real-world Impact</p>
                </div>
              </div>
            </div>
            {/* small badges */}
            <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
              {[
                { icon: 'groups', label: 'Cross-functional Team', sub: 'Dev + AI + Design' },
                { icon: 'verified', label: 'Production-Ready', sub: 'Live & Tested' },
              ].map(b => (
                <div key={b.label} style={{ flex: 1, background: '#f0f4ff', borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="material-symbols-outlined" style={{ color: '#0061a3', fontSize: 20 }}>{b.icon}</span>
                  <div>
                    <p style={{ fontSize: 11, fontWeight: 700, color: '#000a3f', margin: 0 }}>{b.label}</p>
                    <p style={{ fontSize: 10, color: '#757683', margin: 0 }}>{b.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Text */}
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
              <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>Who We Are</span>
            </div>
            <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 38, fontWeight: 800, color: '#000a3f', lineHeight: 1.15, margin: '0 0 20px' }}>
              A team that turns{' '}
              <span style={{ color: '#0061a3' }}>ideas</span><br />into real products.
            </h2>
            <p style={{ fontSize: 15, color: '#5a5d6a', lineHeight: 1.8, margin: '0 0 20px' }}>
              We are a team of developers, machine learning engineers, and designers. Hear Me is our flagship product — a real-time AI system that recognizes Moroccan Sign Language and converts it into text, making communication accessible for the deaf and mute community.
            </p>
            <p style={{ fontSize: 15, color: '#5a5d6a', lineHeight: 1.8, margin: '0 0 30px' }}>
              From data collection with <strong>Association Mouna de Casablanca</strong> to training custom deep learning models and shipping a full-stack web platform — we own the entire product lifecycle.
            </p>
            <div style={{ display: 'flex', gap: 36, marginBottom: 32 }}>
              {[{ v: '31', l: 'Sign Classes' }, { v: '96%', l: 'Model Accuracy' }, { v: '12K+', l: 'Training Samples' }].map(s => (
                <div key={s.l}>
                  <p style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 30, fontWeight: 800, color: '#0061a3', margin: 0 }}>{s.v}</p>
                  <p style={{ fontSize: 12, color: '#9a9daa', margin: '2px 0 0', fontWeight: 600 }}>{s.l}</p>
                </div>
              ))}
            </div>
            <button onClick={onLaunch} style={{ background: '#000a3f', color: '#fff', borderRadius: 999, padding: '13px 30px', fontSize: 14, fontWeight: 700, border: 'none', cursor: 'pointer' }}>
              See It In Action →
            </button>
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── WHAT WE BUILT ─────────────────────────────────────────────── */}
      <section style={{ padding: '72px 80px', background: 'rgba(242,244,246,0.93)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 44 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
              <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>What We Built</span>
            </div>
            <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 34, fontWeight: 800, color: '#000a3f', lineHeight: 1.2, margin: 0 }}>
              An End-to-End AI Platform<br />
              <span style={{ color: '#0061a3' }}>We Designed & Shipped</span>
            </h2>
          </div>
          <button onClick={onLaunch} style={{ background: '#0061a3', color: '#fff', borderRadius: 999, padding: '12px 28px', fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer', flexShrink: 0 }}>
            Launch App →
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 20 }}>
          {[
            { icon: 'back_hand',     title: 'Hand Landmark Engine',  desc: 'We integrated MediaPipe HandLandmarker to extract 21 precise 3D keypoints per hand, frame by frame, in real time through a WebSocket stream.', tag: 'MediaPipe' },
            { icon: 'model_training', title: 'Custom ML Model',       desc: 'We collected 12,979 samples, engineered features, and trained an MLP v3 classifier that reaches 96.17% accuracy across 31 Arabic sign classes.', tag: 'Keras · TensorFlow' },
            { icon: 'translate',     title: 'Full-Stack Platform',   desc: 'FastAPI backend, React + TypeScript frontend, Groq LLM for natural language correction — all connected via real-time WebSocket.', tag: 'FastAPI · React' },
          ].map(s => (
            <div key={s.title} style={{ background: '#fff', borderRadius: 22, padding: '30px 28px', border: '1.5px solid #e8eaed', boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }}>
              <div style={{ width: 56, height: 56, borderRadius: 18, background: '#e8f0fe', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
                <span className="material-symbols-outlined" style={{ color: '#0061a3', fontSize: 28 }}>{s.icon}</span>
              </div>
              <div style={{ display: 'inline-block', background: '#f0f4ff', color: '#0061a3', fontSize: 10, fontWeight: 700, borderRadius: 999, padding: '3px 12px', marginBottom: 12, letterSpacing: '0.06em' }}>{s.tag}</div>
              <h3 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 17, fontWeight: 700, color: '#000a3f', margin: '0 0 10px' }}>{s.title}</h3>
              <p style={{ fontSize: 14, color: '#5a5d6a', lineHeight: 1.7, margin: 0 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <ParallaxGap />

      {/* ── TEAM PHOTO STRIP ─────────────────────────────────────────── */}
      <section style={{ padding: '72px 80px', background: 'rgba(255,255,255,0.93)' }}>
        <div style={{ display: 'flex', gap: 64, alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
              <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>How We Work</span>
            </div>
            <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 34, fontWeight: 800, color: '#000a3f', lineHeight: 1.2, margin: '0 0 20px' }}>
              We move fast,<br />
              <span style={{ color: '#0061a3' }}>we ship real things.</span>
            </h2>
            <p style={{ fontSize: 15, color: '#5a5d6a', lineHeight: 1.8, margin: '0 0 28px' }}>
              Every feature in Hear Me was built collaboratively — from dataset design and model training to frontend UX and WebSocket architecture. We iterate quickly, validate with real users, and deploy products that work.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                { icon: 'dataset', text: 'Data collection & annotation with sign language experts' },
                { icon: 'model_training', text: 'Custom ML training pipeline with augmentation strategies' },
                { icon: 'rocket_launch', text: 'Full-stack deployment — frontend, backend in one platform' },
              ].map(item => (
                <div key={item.text} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: '#e8f0fe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined" style={{ color: '#0061a3', fontSize: 18 }}>{item.icon}</span>
                  </div>
                  <p style={{ fontSize: 14, color: '#454651', margin: 0, lineHeight: 1.6, paddingTop: 8 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </div>
          <div style={{ flexShrink: 0, width: 460, height: 320, borderRadius: 24, overflow: 'hidden' }}>
            <img src="/img-team1.jpg" alt="Team working" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── HOW IT WORKS ─────────────────────────────────────────────── */}
      <section style={{ padding: '72px 80px 80px', background: 'rgba(242,244,246,0.93)', position: 'relative', overflow: 'hidden' }}>
        <div style={{ textAlign: 'center', marginBottom: 56 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
            <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>The Product</span>
            <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
          </div>
          <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 34, fontWeight: 800, color: '#000a3f', margin: '0 auto', maxWidth: 460 }}>
            From gesture to word —{' '}
            <span style={{ color: '#0061a3' }}>in milliseconds.</span>
          </h2>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 0, position: 'relative' }}>
          <div style={{ position: 'absolute', top: 35, left: '12.5%', right: '12.5%', height: 2, background: 'linear-gradient(90deg,#0061a3,#4da8ff,#0061a3)', zIndex: 0 }} />
          {[
            { n: '01', icon: 'videocam',      title: 'Camera Capture',   desc: 'Live webcam streams your hand at 60 fps into the processing pipeline.' },
            { n: '02', icon: 'back_hand',     title: 'Landmark Extract', desc: 'MediaPipe locates 21 hand keypoints with sub-pixel precision.' },
            { n: '03', icon: 'model_training', title: 'AI Classification', desc: 'Our MLP v3 model identifies the sign across 31 Arabic letter classes.' },
            { n: '04', icon: 'translate',     title: 'Word Output',      desc: 'Stable letters build words, refined to natural Arabic by Groq LLM.' },
          ].map((s, i) => (
            <div key={s.n} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative', zIndex: 1, padding: '0 16px' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: i % 2 === 0 ? '#000a3f' : '#0061a3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 22, boxShadow: '0 8px 28px rgba(0,10,63,0.22)', border: '4px solid #f2f4f6' }}>
                <span className="material-symbols-outlined" style={{ color: '#fff', fontSize: 28 }}>{s.icon}</span>
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#0061a3', letterSpacing: '0.1em', margin: '0 0 7px', display: 'block' }}>{s.n}</span>
              <h4 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 15, fontWeight: 700, color: '#000a3f', margin: '0 0 10px' }}>{s.title}</h4>
              <p style={{ fontSize: 13, color: '#757683', lineHeight: 1.65, margin: 0 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────── */}
      <section style={{ padding: '64px 80px', position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 40 }}>
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,8,40,0.88)' }} />
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 32, fontWeight: 800, color: '#fff', margin: '0 0 10px', lineHeight: 1.2 }}>
            See the product live.
          </h2>
          <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.5)', margin: 0 }}>Launch the app and experience real-time sign language recognition in your browser.</p>
        </div>
        <button onClick={onLaunch} style={{ background: '#4da8ff', color: '#000a3f', borderRadius: 999, padding: '16px 44px', fontSize: 15, fontWeight: 800, border: 'none', cursor: 'pointer', flexShrink: 0, boxShadow: '0 8px 32px rgba(77,168,255,0.35)', position: 'relative', zIndex: 1, whiteSpace: 'nowrap' }}>
          Launch App →
        </button>
      </section>
    </div>
  )
}

// ── History Page ───────────────────────────────────────────────────────────────
function HistoryPage({ log, wordBuf, sentence, onClear }: { log: HistoryEntry[]; wordBuf: string[]; sentence: string; onClear: () => void }) {
  return (
    <div style={{ flex: 1, overflowY: 'auto', background: '#eef0f3', padding: '36px 60px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 28, fontWeight: 800, color: '#000a3f', margin: '0 0 6px' }}>Session History</h1>
          <p style={{ fontSize: 14, color: '#757683', margin: 0 }}>Words recognized and committed in this session</p>
        </div>
        {log.length > 0 && (
          <button onClick={onClear} style={{ background: '#fff', color: '#ba1a1a', borderRadius: 999, padding: '10px 22px', fontSize: 13, fontWeight: 600, border: '1.5px solid #ba1a1a', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
            Clear Session
          </button>
        )}
      </div>

      {sentence && (
        <div style={{ background: '#000a3f', borderRadius: 20, padding: '24px 30px', marginBottom: 20, boxShadow: '0 4px 20px rgba(0,10,63,0.2)' }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 10px' }}>Current Sentence</p>
          <p style={{ fontSize: 22, fontWeight: 700, color: '#fff', direction: 'rtl', fontFamily: 'Arial,sans-serif', margin: 0, lineHeight: 1.5 }}>{sentence}</p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 20 }}>
        {[
          { label: 'Words This Session', value: log.length },
          { label: 'Total Letters Signed', value: log.reduce((a, e) => a + e.letters.length, 0) },
          { label: 'Words in Sentence', value: wordBuf.length },
        ].map(s => (
          <div key={s.label} style={{ background: '#fff', borderRadius: 18, padding: '22px 24px', border: '1px solid #e8eaed', boxShadow: '0 1px 6px rgba(0,0,0,0.04)' }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#757683', letterSpacing: '0.07em', textTransform: 'uppercase', margin: '0 0 8px' }}>{s.label}</p>
            <p style={{ fontSize: 34, fontWeight: 800, color: '#000a3f', margin: 0, fontFamily: 'Montserrat,sans-serif' }}>{s.value}</p>
          </div>
        ))}
      </div>

      {log.length === 0 ? (
        <div style={{ background: '#fff', borderRadius: 24, padding: '72px 40px', textAlign: 'center', border: '1px solid #e8eaed', boxShadow: '0 1px 6px rgba(0,0,0,0.04)' }}>
          <span className="material-symbols-outlined" style={{ fontSize: 52, color: '#d0d3d8', marginBottom: 14, display: 'block' }}>history</span>
          <p style={{ fontSize: 16, color: '#757683', margin: '0 0 6px', fontWeight: 600 }}>No words signed yet</p>
          <p style={{ fontSize: 14, color: '#b0b3bb', margin: 0 }}>Go to the App tab and start signing — each committed word will appear here.</p>
        </div>
      ) : (
        <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #e8eaed', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.04)' }}>
          {log.map((entry, i) => (
            <div key={entry.id} style={{ padding: '16px 24px', borderBottom: i < log.length - 1 ? '1px solid #f2f4f6' : 'none', display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 42, height: 42, borderRadius: 13, background: '#000a3f', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', fontFamily: 'Montserrat,sans-serif' }}>#{log.length - i}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 20, fontWeight: 700, color: '#000a3f', fontFamily: 'Arial,sans-serif', direction: 'rtl' }}>{entry.word}</span>
                <span style={{ fontSize: 12, color: '#c5c5d3', fontFamily: 'monospace', marginLeft: 12 }}>← {entry.letters}</span>
              </div>
              <span style={{ fontSize: 12, color: '#b0b3bb', flexShrink: 0 }}>{entry.time.toLocaleTimeString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Full Chat Page ─────────────────────────────────────────────────────────────
function FullChatPage({ messages, chatInput, setChatInput, sendChat, chatLoading }: {
  messages: ChatMessage[]
  chatInput: string
  setChatInput: (v: string) => void
  sendChat: () => void
  chatLoading: boolean
}) {
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  return (
    <div style={{ flex: 1, overflow: 'hidden', display: 'flex', background: '#eef0f3', padding: '24px 60px', gap: 20 }}>

      {/* Chat panel */}
      <div style={{ flex: 1, background: '#fff', borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column', border: '1px solid #e8eaed', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <div style={{ background: '#000a3f', padding: '20px 26px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 14, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-symbols-outlined" style={{ color: '#fff', fontSize: 22 }}>smart_toy</span>
          </div>
          <div>
            <p style={{ fontSize: 16, fontWeight: 700, color: '#fff', margin: 0, fontFamily: 'Montserrat,sans-serif' }}>Hear Me Assistant</p>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', margin: 0 }}>LSM Guide · Powered by Groq</p>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10, background: '#f7f9fb' }}>
          {messages.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                background: m.role === 'user' ? '#000a3f' : '#fff',
                color: m.role === 'user' ? '#fff' : '#191c1e',
                padding: '12px 16px', borderRadius: 18, fontSize: 14, maxWidth: '70%',
                borderBottomRightRadius: m.role === 'user' ? 4 : 18,
                borderBottomLeftRadius:  m.role === 'assistant' ? 4 : 18,
                boxShadow: '0 2px 8px rgba(0,0,0,0.06)', lineHeight: 1.6,
              }}>{m.text}</div>
              {m.role === 'assistant' && m.signs && m.signs.length > 0 && (
                <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap', maxWidth: '70%' }}>
                  {m.signs.map((name, si) => {
                    const entry = SIGN_LETTERS.find(s => s.letter.toLowerCase() === name.toLowerCase())
                    if (!entry) return null
                    return (
                      <div key={si} style={{ background: '#fff', border: '1.5px solid #e8eaed', borderRadius: 14, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.07)', width: 110 }}>
                        <img src={entry.img} alt={entry.letter} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', display: 'block' }} />
                        <div style={{ padding: '6px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#454651' }}>{entry.letter}</span>
                          <span style={{ fontSize: 20, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: '#000a3f', fontWeight: 700 }}>{entry.arabic}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
          {chatLoading && (
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <div style={{ background: '#fff', padding: '12px 16px', borderRadius: 18, borderBottomLeftRadius: 4, fontSize: 14, color: '#757683', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>Thinking…</div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div style={{ padding: '14px 20px', borderTop: '1px solid #e8eaed', background: '#fff' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#f2f4f6', borderRadius: 999, padding: '10px 16px' }}>
            <input value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChat()}
              placeholder="Ask about a Moroccan sign language gesture…"
              style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: 14, color: '#191c1e' }} />
            <button onClick={sendChat} style={{ background: '#000a3f', border: 'none', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <span className="material-symbols-outlined" style={{ color: '#fff', fontSize: 18 }}>send</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <div style={{ width: 280, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ background: '#fff', borderRadius: 20, padding: '24px 22px', border: '1px solid #e8eaed', boxShadow: '0 1px 6px rgba(0,0,0,0.04)' }}>
          <p style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 14, fontWeight: 700, color: '#000a3f', margin: '0 0 14px' }}>Try asking…</p>
          {[
            'How do I sign the letter ع?',
            "What's the sign for \"hello\" in LSM?",
            'How do two hands form a space?',
            'What makes LSM unique?',
          ].map(q => (
            <button key={q} onClick={() => setChatInput(q)} style={{ width: '100%', background: '#f7f9fb', border: '1px solid #e8eaed', borderRadius: 12, padding: '10px 14px', fontSize: 13, color: '#454651', cursor: 'pointer', textAlign: 'left', marginBottom: 8, display: 'block', lineHeight: 1.4 }}>{q}</button>
          ))}
        </div>
        <div style={{ background: '#000a3f', borderRadius: 20, padding: '24px 22px' }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 8px' }}>Powered by</p>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#fff', margin: '0 0 6px', fontFamily: 'Montserrat,sans-serif' }}>Groq + Llama</p>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', margin: 0, lineHeight: 1.55 }}>Context-aware LSM assistant with knowledge of Moroccan sign conventions and Arabic letters.</p>
        </div>
      </div>
    </div>
  )
}

// ── About Page ─────────────────────────────────────────────────────────────────
function AboutPage() {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>

      {/* ── HERO ───────────────────────────────────────────────────── */}
      <section style={{ minHeight: 680, position: 'relative', display: 'flex', alignItems: 'center', padding: '80px 80px' }}>
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,8,40,0.88)' }} />
        <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 60, width: '100%' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(77,168,255,0.15)', border: '1px solid rgba(77,168,255,0.3)', borderRadius: 999, padding: '6px 18px', marginBottom: 28 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#4da8ff', display: 'inline-block' }} />
              <span style={{ fontSize: 12, color: '#4da8ff', fontWeight: 700, letterSpacing: '0.06em' }}>THE COMPANY BEHIND THE PRODUCT</span>
            </div>
            <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 54, fontWeight: 800, color: '#fff', lineHeight: 1.1, margin: '0 0 22px' }}>
              We are <span style={{ color: '#4da8ff' }}>Hear Me.</span>
            </h1>
            <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.55)', lineHeight: 1.8, margin: 0, maxWidth: 520 }}>
              A team of developers and machine learning engineers building AI products that matter. Our flagship platform recognizes Moroccan Sign Language in real time — turning hand gestures into text, bridging two worlds.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, flexShrink: 0 }}>
            {[
              { val: '31',    label: 'Sign Classes' },
              { val: '96%',   label: 'Accuracy' },
              { val: '12K+',  label: 'Data Samples' },
              { val: '<200ms', label: 'Detection Time' },
            ].map(s => (
              <div key={s.label} style={{ background: 'rgba(255,255,255,0.07)', backdropFilter: 'blur(10px)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 18, padding: '22px 24px', textAlign: 'center', minWidth: 140 }}>
                <p style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 28, fontWeight: 800, color: '#4da8ff', margin: 0 }}>{s.val}</p>
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', margin: '4px 0 0', fontWeight: 600 }}>{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── OUR TEAM ─────────────────────────────────────────────────── */}
      <section style={{ minHeight: 680, background: 'rgba(255,255,255,0.93)', display: 'flex', alignItems: 'center', padding: '80px 80px' }}>
        <div style={{ width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
            <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>Our Team</span>
          </div>
          <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 38, fontWeight: 800, color: '#000a3f', margin: '0 0 40px' }}>
            The people who <span style={{ color: '#0061a3' }}>built this.</span>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
            <div style={{ borderRadius: 20, overflow: 'hidden', height: 280, position: 'relative' }}>
              <img src="/img-team2.jpg" alt="The team" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,10,63,0.82) 0%, transparent 55%)' }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '18px 20px' }}>
                <p style={{ color: '#fff', fontSize: 14, fontWeight: 700, margin: 0 }}>The Team</p>
                <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 12, margin: '2px 0 0' }}>Developers · ML Engineers</p>
              </div>
            </div>
            <div style={{ borderRadius: 20, overflow: 'hidden', height: 280, position: 'relative' }}>
              <img src="/img-planning.jpg" alt="Planning" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,10,63,0.75) 0%, transparent 55%)' }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '18px 20px' }}>
                <p style={{ color: '#fff', fontSize: 14, fontWeight: 700, margin: 0 }}>How We Work</p>
                <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 12, margin: '2px 0 0' }}>Collaborative · Iterative · Shipped</p>
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
            {[
              { icon: 'code',           role: 'Full-Stack Dev',   desc: 'React · TypeScript · FastAPI · WebSocket real-time pipeline', color: '#0061a3', bg: '#e8f0fe' },
              { icon: 'model_training',  role: 'ML / AI Engineer', desc: 'Dataset design · Keras MLP · MediaPipe integration · Inference optimization', color: '#7c3aed', bg: '#f3e8ff' },
              { icon: 'design_services', role: 'UX & Design',      desc: 'Interface design · User flows · Visual systems · Accessibility', color: '#0891b2', bg: '#e0f2fe' },
            ].map(r => (
              <div key={r.role} style={{ background: '#fff', borderRadius: 16, padding: '20px 22px', border: '1px solid #e8eaed', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                <div style={{ width: 44, height: 44, borderRadius: 13, background: r.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <span className="material-symbols-outlined" style={{ color: r.color, fontSize: 22 }}>{r.icon}</span>
                </div>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#000a3f', margin: '0 0 7px' }}>{r.role}</p>
                <p style={{ fontSize: 13, color: '#757683', lineHeight: 1.6, margin: 0 }}>{r.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── MISSION + PARTNERS ─────────────────────────────────────── */}
      <section style={{ minHeight: 680, background: 'rgba(242,244,246,0.93)', display: 'flex', alignItems: 'center', padding: '80px 80px' }}>
        <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
              <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>Our Mission</span>
            </div>
            <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 38, fontWeight: 800, color: '#000a3f', lineHeight: 1.15, margin: '0 0 24px' }}>
              Technology that <span style={{ color: '#0061a3' }}>removes barriers.</span>
            </h2>
            <p style={{ fontSize: 15, color: '#454651', lineHeight: 1.8, margin: '0 0 18px' }}>
              Hear Me exists to make communication accessible for the deaf and mute community — providing a real-time tool to recognize Moroccan Sign Language and transform it into text anyone can read.
            </p>
            <p style={{ fontSize: 15, color: '#454651', lineHeight: 1.8, margin: 0 }}>
              This is not a demo. It is a production-grade platform: live camera, 21-point hand landmark extraction, a 96%+ accurate classifier, and an LLM correcting the final words into natural Arabic.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ background: 'rgba(255,255,255,0.93)', borderRadius: 20, padding: '28px 30px', border: '1px solid #e8eaed', flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div style={{ width: 44, height: 44, borderRadius: 13, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span className="material-symbols-outlined" style={{ color: '#16a34a', fontSize: 22 }}>diversity_3</span>
                </div>
                <div>
                  <h3 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 16, fontWeight: 700, color: '#000a3f', margin: 0 }}>Association Mouna</h3>
                  <span style={{ fontSize: 11, fontWeight: 700, background: '#f0fdf4', color: '#16a34a', borderRadius: 999, padding: '2px 10px', border: '1px solid #bbf7d0' }}>Partner Organization</span>
                </div>
              </div>
              <p style={{ fontSize: 14, color: '#454651', lineHeight: 1.75, margin: 0 }}>
                Our ground-truth partner in Casablanca. They support deaf and mute children and validated the sign conventions used in our training dataset — ensuring real-world accuracy.
              </p>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.93)', borderRadius: 20, padding: '28px 30px', border: '1px solid #e8eaed', flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div style={{ width: 44, height: 44, borderRadius: 13, background: '#fef9c3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span className="material-symbols-outlined" style={{ color: '#ca8a04', fontSize: 22 }}>emoji_events</span>
                </div>
                <div>
                  <h3 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 16, fontWeight: 700, color: '#000a3f', margin: 0 }}>Social Impact Focus</h3>
                  <span style={{ fontSize: 11, fontWeight: 700, background: '#fefce8', color: '#ca8a04', borderRadius: 999, padding: '2px 10px', border: '1px solid #fde68a' }}>Accessibility First</span>
                </div>
              </div>
              <p style={{ fontSize: 14, color: '#454651', lineHeight: 1.75, margin: 0 }}>
                Every decision — from dataset collection to UI design — is driven by making communication technology genuinely inclusive.
              </p>
            </div>
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── AI MODEL EVOLUTION ─────────────────────────────────────── */}
      <section style={{ minHeight: 680, background: 'rgba(255,255,255,0.93)', display: 'flex', alignItems: 'center', padding: '80px 80px' }}>
        <div style={{ width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <div style={{ width: 3, height: 16, background: '#7c3aed', borderRadius: 2 }} />
            <span style={{ fontSize: 13, color: '#7c3aed', fontWeight: 600 }}>AI Research</span>
          </div>
          <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 38, fontWeight: 800, color: '#000a3f', margin: '0 0 48px' }}>
            Our model — <span style={{ color: '#7c3aed' }}>built in iterations.</span>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 20 }}>
            {[
              { ver: 'v1', title: 'Baseline MLP',   acc: '95.34%', desc: 'Clean MLP trained on raw landmark data. 31 classes, 12,979 samples. No augmentation.',             active: false },
              { ver: 'v2', title: '+ Rotation Aug', acc: '95.96%', desc: 'Added ±20° rotation augmentation — 9× more data. Better angular invariance across hand angles.',  active: false },
              { ver: 'v3', title: '+ Noise Aug',    acc: '96.17%', desc: 'Scale ±15% + Gaussian noise σ=0.01 on top of v2. Best validation accuracy — currently live.',     active: true },
            ].map(m => (
              <div key={m.ver} style={{ background: m.active ? '#000a3f' : '#f7f9fb', borderRadius: 22, padding: '30px 28px', border: m.active ? 'none' : '1px solid #e8eaed', position: 'relative', boxShadow: m.active ? '0 12px 40px rgba(0,10,63,0.25)' : '0 2px 8px rgba(0,0,0,0.04)' }}>
                {m.active && <span style={{ position: 'absolute', top: 18, right: 18, fontSize: 10, fontWeight: 700, background: '#4da8ff', color: '#000a3f', borderRadius: 999, padding: '4px 12px' }}>LIVE</span>}
                <p style={{ fontSize: 11, fontWeight: 700, color: m.active ? 'rgba(255,255,255,0.35)' : '#c5c5d3', letterSpacing: '0.1em', textTransform: 'uppercase', margin: '0 0 10px' }}>{m.ver}</p>
                <p style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 18, fontWeight: 700, color: m.active ? '#fff' : '#000a3f', margin: '0 0 8px' }}>{m.title}</p>
                <p style={{ fontSize: 36, fontWeight: 800, color: m.active ? '#4da8ff' : '#0061a3', margin: '0 0 18px', fontFamily: 'Montserrat,sans-serif' }}>{m.acc}</p>
                <p style={{ fontSize: 14, color: m.active ? 'rgba(255,255,255,0.5)' : '#757683', lineHeight: 1.65, margin: 0 }}>{m.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <ParallaxGap />

      {/* ── TECH STACK ─────────────────────────────────────────────── */}
      <section style={{ minHeight: 680, background: 'rgba(242,244,246,0.93)', display: 'flex', alignItems: 'center', padding: '80px 80px' }}>
        <div style={{ width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <div style={{ width: 3, height: 16, background: '#0061a3', borderRadius: 2 }} />
            <span style={{ fontSize: 13, color: '#0061a3', fontWeight: 600 }}>The Stack</span>
          </div>
          <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 38, fontWeight: 800, color: '#000a3f', margin: '0 0 48px' }}>
            What we <span style={{ color: '#0061a3' }}>shipped.</span>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20 }}>
            {[
              { layer: 'Frontend', stack: 'React · TypeScript · Vite', icon: 'web',           color: '#0061a3', bg: '#e8f0fe' },
              { layer: 'Backend',  stack: 'FastAPI · Python · WebSocket', icon: 'dns',         color: '#16a34a', bg: '#dcfce7' },
              { layer: 'AI / ML',  stack: 'Keras · TensorFlow · MediaPipe', icon: 'model_training', color: '#7c3aed', bg: '#f3e8ff' },
              { layer: 'LLM',      stack: 'Groq API · llama3 · Real-time NLP', icon: 'translate', color: '#0891b2', bg: '#e0f2fe' },
            ].map(t => (
              <div key={t.layer} style={{ background: 'rgba(255,255,255,0.93)', borderRadius: 20, padding: '28px 24px', border: '1px solid #e8eaed', boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }}>
                <div style={{ width: 52, height: 52, borderRadius: 16, background: t.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
                  <span className="material-symbols-outlined" style={{ color: t.color, fontSize: 26 }}>{t.icon}</span>
                </div>
                <p style={{ fontSize: 12, fontWeight: 800, color: t.color, letterSpacing: '0.06em', textTransform: 'uppercase', margin: '0 0 8px' }}>{t.layer}</p>
                <p style={{ fontSize: 14, color: '#454651', margin: 0, lineHeight: 1.6 }}>{t.stack}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

    </div>
  )
}

// ── Data Quality Page ──────────────────────────────────────────────────────────
const LOST_DATA = [
  { cls: 6,  name: 'Kha',          arabic: 'خ', lost: 218 },
  { cls: 18, name: 'Ghain',        arabic: 'غ', lost: 141 },
  { cls: 5,  name: 'Ha',           arabic: 'ح', lost: 125 },
  { cls: 25, name: 'Ha2',          arabic: 'ه', lost: 118 },
  { cls: 13, name: 'Sad',          arabic: 'ص', lost: 111 },
  { cls: 3,  name: 'Tha',          arabic: 'ث', lost: 110 },
  { cls: 4,  name: 'Jim',          arabic: 'ج', lost: 105 },
  { cls: 15, name: 'Ta2',          arabic: 'ط', lost: 104 },
  { cls: 1,  name: 'Ba',           arabic: 'ب', lost: 86  },
  { cls: 28, name: 'Laa',          arabic: 'لا', lost: 79 },
  { cls: 27, name: 'Ya',           arabic: 'ي', lost: 74  },
  { cls: 0,  name: 'Alef',         arabic: 'ا', lost: 71  },
  { cls: 26, name: 'Waw',          arabic: 'و', lost: 70  },
  { cls: 29, name: 'TaMarbuta',    arabic: 'ة', lost: 70  },
  { cls: 14, name: 'Dad',          arabic: 'ض', lost: 66  },
  { cls: 23, name: 'Mim',          arabic: 'م', lost: 66  },
  { cls: 17, name: 'Ain',          arabic: 'ع', lost: 65  },
  { cls: 12, name: 'Shin',         arabic: 'ش', lost: 63  },
  { cls: 19, name: 'Fa',           arabic: 'ف', lost: 61  },
  { cls: 7,  name: 'Dal',          arabic: 'د', lost: 60  },
  { cls: 8,  name: 'Thal',         arabic: 'ذ', lost: 59  },
  { cls: 16, name: 'Dha',          arabic: 'ظ', lost: 49  },
  { cls: 24, name: 'Nun',          arabic: 'ن', lost: 49  },
  { cls: 20, name: 'Qaf',          arabic: 'ق', lost: 48  },
  { cls: 2,  name: 'Ta',           arabic: 'ت', lost: 35  },
  { cls: 21, name: 'Kaf',          arabic: 'ك', lost: 35  },
  { cls: 22, name: 'Lam',          arabic: 'ل', lost: 35  },
  { cls: 9,  name: 'Ra',           arabic: 'ر', lost: 31  },
  { cls: 11, name: 'Sin',          arabic: 'س', lost: 22  },
  { cls: 30, name: 'AlefMaqsura',  arabic: 'ى', lost: 11  },
  { cls: 10, name: 'Zay',          arabic: 'ز', lost: 9   },
]

function DataPage() {
  const MAX = 218
  const getSeverity = (lost: number) => {
    if (lost >= 150) return { label: 'Critical', color: '#ba1a1a', bg: '#ffdad6', bar: '#ba1a1a' }
    if (lost >= 100) return { label: 'High',     color: '#b34c00', bg: '#ffe5d0', bar: '#e65100' }
    if (lost >= 50)  return { label: 'Medium',   color: '#7a5900', bg: '#fff0c0', bar: '#f9a825' }
    return               { label: 'Low',      color: '#1b5e20', bg: '#d8f5d8', bar: '#43a047' }
  }

  const total = LOST_DATA.reduce((s, d) => s + d.lost, 0)

  return (
    <div style={{ flex: 1, overflowY: 'auto', background: '#eef0f3' }}>

      {/* Header */}
      <div style={{ background: '#000a3f', padding: '28px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 8 }}>
          <span className="material-symbols-outlined" style={{ color: '#ff8a80', fontSize: 28 }}>warning</span>
          <h1 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 22, fontWeight: 800, color: '#fff', margin: 0 }}>
            Dataset Gap Analysis — v4 Model
          </h1>
        </div>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', margin: 0, maxWidth: 680 }}>
          During landmark extraction, MediaPipe failed to detect a hand in <strong style={{ color: '#ff8a80' }}>{total.toLocaleString()} images</strong> out of 27,661 total.
          These missing samples make the model weaker on those specific letters — test them below and feel the difference.
        </p>

        {/* Summary pills */}
        <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          {[
            { label: 'Critical  ≥150', color: '#ba1a1a', bg: 'rgba(186,26,26,0.2)' },
            { label: 'High  ≥100',     color: '#e65100', bg: 'rgba(230,81,0,0.2)'  },
            { label: 'Medium  ≥50',    color: '#f9a825', bg: 'rgba(249,168,37,0.2)'},
            { label: 'Low  <50',       color: '#43a047', bg: 'rgba(67,160,71,0.2)' },
          ].map(p => (
            <div key={p.label} style={{ background: p.bg, border: `1px solid ${p.color}`, borderRadius: 999, padding: '4px 14px', fontSize: 12, fontWeight: 700, color: p.color }}>
              {p.label}
            </div>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div style={{ padding: '24px 32px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
          {LOST_DATA.map(item => {
            const sev = getSeverity(item.lost)
            const pct = Math.round(item.lost / MAX * 100)
            return (
              <div key={item.cls} style={{
                background: '#fff',
                borderRadius: 16,
                overflow: 'hidden',
                border: `2px solid ${sev.color}`,
                boxShadow: item.lost >= 100 ? `0 4px 16px ${sev.color}33` : '0 2px 8px rgba(0,0,0,0.06)',
                position: 'relative',
              }}>
                {/* Severity badge */}
                <div style={{
                  position: 'absolute', top: 8, left: 8, zIndex: 2,
                  background: sev.color, color: '#fff',
                  borderRadius: 999, padding: '2px 10px',
                  fontSize: 10, fontWeight: 800, letterSpacing: '0.04em',
                }}>
                  {sev.label}
                </div>

                {/* Class badge top-right */}
                <div style={{
                  position: 'absolute', top: 8, right: 8, zIndex: 2,
                  background: 'rgba(0,10,63,0.75)', color: '#4da8ff',
                  borderRadius: 8, padding: '2px 8px',
                  fontSize: 11, fontWeight: 800,
                }}>
                  #{item.cls}
                </div>

                {/* Sign image */}
                <img
                  src={SIGN_LETTERS[item.cls]?.img ?? ''}
                  alt={item.name}
                  style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', display: 'block' }}
                />

                {/* Info */}
                <div style={{ padding: '10px 12px 12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#000a3f' }}>{item.name}</span>
                    <span style={{ fontSize: 28, fontFamily: 'Arial,sans-serif', direction: 'rtl', color: sev.color, fontWeight: 700, lineHeight: 1 }}>{item.arabic}</span>
                  </div>

                  {/* Loss bar */}
                  <div style={{ height: 6, borderRadius: 999, background: '#eceef0', marginBottom: 5, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: sev.bar, transition: 'width 0.5s ease' }} />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: sev.color }}>{item.lost} imgs lost</span>
                    <span style={{ fontSize: 10, color: '#9a9daa' }}>{pct}% of worst</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer note */}
        <div style={{ marginTop: 24, background: '#fff3cd', border: '1px solid #f9a825', borderRadius: 14, padding: '14px 20px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span className="material-symbols-outlined" style={{ color: '#f9a825', fontSize: 20, flexShrink: 0, marginTop: 1 }}>lightbulb</span>
          <p style={{ fontSize: 13, color: '#7a5900', margin: 0, lineHeight: 1.6 }}>
            <strong>Fix plan:</strong> Run <code>manual_bbox.py</code> on the 2,246 lost images — draw bounding boxes so MediaPipe can re-detect.
            Fixing just the top 8 Critical/High letters recovers ~1,100 images and will push accuracy from 94% toward 96–97%.
          </p>
        </div>
      </div>
    </div>
  )
}

// ── Shared components ──────────────────────────────────────────────────────────
function ToggleCard({ icon, label, sub, badge, checked, onChange, active }: {
  icon: string; label: string; sub: string; badge?: string
  checked: boolean; onChange: (v: boolean) => void; active?: boolean
}) {
  return (
    <div onClick={() => onChange(!checked)} style={{ background: '#fff', border: `1.5px solid ${active ? '#4da8ff' : '#e6e8ea'}`, borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', boxShadow: active ? '0 4px 16px rgba(77,168,255,0.18)' : '0 1px 4px rgba(0,0,0,0.05)', transition: 'all 0.15s' }}>
      <div style={{ width: 44, height: 44, borderRadius: 12, background: checked ? '#0061a3' : '#eceef0', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <span className="material-symbols-outlined" style={{ color: checked ? '#fff' : '#454651', fontSize: 22 }}>{icon}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#191c1e', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{label}</p>
          {badge && <span style={{ fontSize: 9, fontWeight: 700, background: '#000c3c', color: '#fff', borderRadius: 999, padding: '2px 7px', flexShrink: 0, whiteSpace: 'nowrap' }}>{badge}</span>}
        </div>
        <p style={{ fontSize: 12, color: '#757683', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</p>
      </div>
      <div style={{ width: 46, height: 26, borderRadius: 999, background: checked ? '#0061a3' : '#c5c5d3', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
        <div style={{ position: 'absolute', top: 3, left: checked ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }} />
      </div>
    </div>
  )
}

function StatCard({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="glass-panel" style={{ borderRadius: 16, padding: '16px 18px', border: '1px solid #c5c5d3', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: '#eceef0', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <span className="material-symbols-outlined" style={{ color: '#0061a3' }}>{icon}</span>
      </div>
      <div>
        <p style={{ fontSize: 11, color: '#757683', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', margin: 0 }}>{label}</p>
        <p style={{ fontSize: 18, fontWeight: 700, color: '#000a3f', margin: 0 }}>{value}</p>
      </div>
    </div>
  )
}
