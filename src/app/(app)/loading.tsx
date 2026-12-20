export default function AppLoading() {
  return (
    <div className="stack" style={{ gap: 18, opacity: 0.75 }} aria-busy="true" aria-label="Loading page">
      <div className="loading-title" />
      <div className="kpi-grid">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card loading-block loading-kpi" />
        ))}
      </div>
      <div className="card loading-block loading-panel" />
    </div>
  );
}
