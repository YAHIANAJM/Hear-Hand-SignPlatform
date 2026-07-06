export default function ComingSoon({ title }: { title: string }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 40 }}>
      <span className="material-symbols-outlined" style={{ fontSize: 48, color: '#c5c5d3' }}>construction</span>
      <h2 style={{ fontFamily: 'Montserrat,sans-serif', fontSize: 18, fontWeight: 800, color: '#000a3f', margin: 0 }}>{title}</h2>
      <p style={{ fontSize: 13, color: '#9a9daa', margin: 0 }}>Coming soon.</p>
    </div>
  )
}
