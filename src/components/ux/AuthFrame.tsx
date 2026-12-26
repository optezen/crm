import type { ReactNode } from 'react';
import { AUTH_EXAMPLE } from '../../../config/auth-example';
import { BrandMark } from '../ui/BrandMark';
import { Icon } from '../ui/Icon';

/** Sign-in, sign-up and password screens: what Optezen does on the left, the form on the right. On a phone the left side shrinks to a short band above the form. */
export function AuthFrame({ children, brand }: { children: ReactNode; brand?: { name: string; logo?: string } | null }) {
  return <main className="auth">
    <section className="auth-story" aria-label="About Optezen">
      <div className="auth-brand"><span className="mark" aria-hidden="true"><Icon name="sparkle" size={18} /></span>Optezen</div>
      <div className="auth-pitch">
        <p className="auth-line"><span>Tell us about your business.</span> <span>We build your CRM.</span></p>
        <p className="auth-sub">Type what you sell and how you work. Optezen sets up your stages, fields and dashboard for you.</p>
        <figure className="auth-demo">
          <blockquote><Icon name="assistant" size={16} /><span>“{AUTH_EXAMPLE.quote}”</span></blockquote>
          <ol aria-label="Stages made from this description">{AUTH_EXAMPLE.stages.map(s => <li key={s}>{s}</li>)}</ol>
        </figure>
      </div>
      <ul className="auth-points">{AUTH_EXAMPLE.points.map(p => <li key={p}><Icon name="tick" size={15} />{p}</li>)}</ul>
    </section>
    <div className="auth-side"><section className="auth-form">{brand && <div className="auth-own"><BrandMark name={brand.name} logo={brand.logo} size="lg" /><strong>{brand.name}</strong></div>}{children}</section></div>
  </main>;
}
