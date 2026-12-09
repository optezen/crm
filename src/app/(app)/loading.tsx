export default function AppLoading() {
  return (
    <div className="stack" style={{ gap: 18, opacity: 0.75 }} aria-busy="true" aria-label="Loading page">
      <div style={{ height: 34, width: 240, borderRadius: 10, background: '#e9e5f8' }} />
      <div className="kpi-grid">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card" style={{ height: 104, background: 'linear-gradient(90deg, #ffffff 0%, #f6f5fc 50%, #ffffff 100%)' }} />
        ))}
      </div>
      <div className="card" style={{ height: 220, background: 'linear-gradient(90deg, #ffffff 0%, #f6f5fc 50%, #ffffff 100%)' }} />
    </div>
  );
}
