type PlaceholderPageProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  points: string[];
};

/** Temporary screen body used while the real screens are being built. */
export default function PlaceholderPage({
  eyebrow,
  title,
  subtitle,
  points,
}: PlaceholderPageProps) {
  return (
    <section className="page">
      <header className="page-header">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
      </header>

      <div className="card placeholder-card">
        <div className="card-icon" aria-hidden="true">
          ◫
        </div>
        <h2>Coming next</h2>
        <p>This route is registered and ready for its real content.</p>
        <ul className="placeholder-list">
          {points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
