import { useState } from 'react'

const SIGNS = [
  { letter: 'Alef',       arabic: 'ا',  img: '/signs/alef.jpg'       },
  { letter: 'Ba',         arabic: 'ب',  img: '/signs/ba.jpg'         },
  { letter: 'Ta',         arabic: 'ت',  img: '/signs/ta.jpg'         },
  { letter: 'Tha',        arabic: 'ث',  img: '/signs/tha.jpg'        },
  { letter: 'Jim',        arabic: 'ج',  img: '/signs/jim.jpg'        },
  { letter: 'Ha',         arabic: 'ح',  img: '/signs/ha.jpg'         },
  { letter: 'Kha',        arabic: 'خ',  img: '/signs/kha.jpg'        },
  { letter: 'Dal',        arabic: 'د',  img: '/signs/dal.jpg'        },
  { letter: 'Thal',       arabic: 'ذ',  img: '/signs/thal.jpg'       },
  { letter: 'Ra',         arabic: 'ر',  img: '/signs/ra.jpg'         },
  { letter: 'Zay',        arabic: 'ز',  img: '/signs/zay.jpg'        },
  { letter: 'Sin',        arabic: 'س',  img: '/signs/sin.jpg'        },
  { letter: 'Shin',       arabic: 'ش',  img: '/signs/shin.jpg'       },
  { letter: 'Sad',        arabic: 'ص',  img: '/signs/sad.jpg'        },
  { letter: 'Dad',        arabic: 'ض',  img: '/signs/dad.jpg'        },
  { letter: 'Ta2',        arabic: 'ط',  img: '/signs/ta2.jpg'        },
  { letter: 'Dha',        arabic: 'ظ',  img: '/signs/dha.jpg'        },
  { letter: 'Ain',        arabic: 'ع',  img: '/signs/ain.jpg'        },
  { letter: 'Ghain',      arabic: 'غ',  img: '/signs/ghain.jpg'      },
  { letter: 'Fa',         arabic: 'ف',  img: '/signs/fa.jpg'         },
  { letter: 'Qaf',        arabic: 'ق',  img: '/signs/qaf.jpg'        },
  { letter: 'Kaf',        arabic: 'ك',  img: '/signs/kaf.jpg'        },
  { letter: 'Lam',        arabic: 'ل',  img: '/signs/lam.jpg'        },
  { letter: 'Mim',        arabic: 'م',  img: '/signs/mim.jpg'        },
  { letter: 'Nun',        arabic: 'ن',  img: '/signs/nun.jpg'        },
  { letter: 'Ha2',        arabic: 'ه',  img: '/signs/ha2.jpg'        },
  { letter: 'Waw',        arabic: 'و',  img: '/signs/waw.jpg'        },
  { letter: 'Ya',         arabic: 'ي',  img: '/signs/ya.jpg'         },
  { letter: 'Laa',        arabic: 'لا', img: '/signs/laa.jpg'        },
  { letter: 'TaMarbuta',  arabic: 'ة',  img: '/signs/tamarbouta.jpg' },
  { letter: 'AL',         arabic: 'ال', img: '/signs/al.jpg'         },
]

interface Props { onClose: () => void }

export default function SignBook({ onClose }: Props) {
  const [selected, setSelected] = useState<number | null>(null)

  const go = (dir: 1 | -1) => {
    setSelected(prev => {
      if (prev === null) return 0
      return (prev + dir + SIGNS.length) % SIGNS.length
    })
  }

  const sign = selected !== null ? SIGNS[selected] : null

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)',
      display: 'flex', flexDirection: 'column',
      animation: 'fadeIn 0.18s ease',
    }} onClick={e => { if (e.target === e.currentTarget) onClose() }}>

      {/* ── Detail view (single sign) ── */}
      {sign !== null && (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 10,
        }} onClick={() => setSelected(null)}>
          <div style={{
            background: '#000a3f', borderRadius: 28, padding: '40px 40px 32px',
            width: 340, display: 'flex', flexDirection: 'column', alignItems: 'center',
            boxShadow: '0 24px 80px rgba(0,0,0,0.6)', border: '1.5px solid rgba(77,168,255,0.3)',
          }} onClick={e => e.stopPropagation()}>

            {/* Badge */}
            <div style={{ position: 'absolute', top: 20, left: 24, background: 'rgba(77,168,255,0.15)', border: '1px solid rgba(77,168,255,0.3)', borderRadius: 999, padding: '3px 10px', fontSize: 10, color: '#4da8ff', fontWeight: 700, letterSpacing: '0.08em' }}>LSM</div>

            {/* Image */}
            <div style={{ width: 240, height: 240, borderRadius: 20, overflow: 'hidden', background: 'rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
              <img src={sign.img} alt={sign.letter}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
              {/* Fallback arabic letter if image missing */}
              <span style={{ fontSize: 100, color: 'rgba(255,255,255,0.12)', fontFamily: 'Arial', position: 'absolute' }}>{sign.arabic}</span>
            </div>

            {/* Arabic letter */}
            <span style={{ fontSize: 64, color: '#fff', fontFamily: 'Arial,sans-serif', lineHeight: 1, marginBottom: 8, direction: 'rtl' }}>{sign.arabic}</span>
            {/* Name */}
            <span style={{ fontSize: 18, fontWeight: 700, color: '#4da8ff', letterSpacing: '0.04em' }}>{sign.letter}</span>
            {/* Counter */}
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 6 }}>{(selected ?? 0) + 1} / {SIGNS.length}</span>

            {/* Navigation */}
            <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
              <button onClick={() => go(-1)} style={navBtn}>‹ Prev</button>
              <button onClick={() => setSelected(null)} style={{ ...navBtn, background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.5)', fontSize: 11 }}>Grid</button>
              <button onClick={() => go(1)}  style={navBtn}>Next ›</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Grid view ── */}
      <div style={{
        margin: 'auto', width: '90vw', maxWidth: 900,
        background: '#0d1b4b', borderRadius: 24,
        display: 'flex', flexDirection: 'column',
        maxHeight: '90vh', overflow: 'hidden',
        boxShadow: '0 32px 100px rgba(0,0,0,0.5)',
        opacity: selected !== null ? 0.15 : 1,
        transition: 'opacity 0.2s',
        pointerEvents: selected !== null ? 'none' : 'auto',
      }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 28px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div>
            <p style={{ fontSize: 18, fontWeight: 700, color: '#fff', margin: 0, fontFamily: 'Montserrat,sans-serif' }}>LSM Sign Reference</p>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0 }}>Moroccan Sign Language — {SIGNS.length} signs</p>
          </div>
          <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 999, width: 36, height: 36, cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>×</button>
        </div>

        {/* Grid */}
        <div style={{ overflowY: 'auto', padding: '24px 24px 32px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 12 }}>
          {SIGNS.map((s, i) => (
            <div key={i} onClick={() => setSelected(i)} style={{
              background: 'rgba(255,255,255,0.04)', borderRadius: 16, padding: '16px 10px 12px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
              cursor: 'pointer', border: '1px solid rgba(255,255,255,0.06)',
              transition: 'all 0.15s',
            }}
              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(77,168,255,0.1)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.04)')}
            >
              {/* Sign image */}
              <div style={{ width: 80, height: 80, borderRadius: 12, overflow: 'hidden', background: 'rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                <img src={s.img} alt={s.letter}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                />
                {/* Fallback */}
                <span style={{ fontSize: 38, color: 'rgba(255,255,255,0.25)', fontFamily: 'Arial', position: 'absolute' }}>{s.arabic}</span>
              </div>

              {/* Arabic */}
              <span style={{ fontSize: 22, color: '#fff', fontFamily: 'Arial,sans-serif', direction: 'rtl', lineHeight: 1 }}>{s.arabic}</span>
              {/* Name */}
              <span style={{ fontSize: 10, color: '#4da8ff', fontWeight: 700, letterSpacing: '0.04em', textAlign: 'center' }}>{s.letter}</span>
            </div>
          ))}
        </div>
      </div>

      <style>{`@keyframes fadeIn { from { opacity:0 } to { opacity:1 } }`}</style>
    </div>
  )
}

const navBtn: React.CSSProperties = {
  background: '#0061a3', color: '#fff', border: 'none', borderRadius: 10,
  padding: '8px 20px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
}
