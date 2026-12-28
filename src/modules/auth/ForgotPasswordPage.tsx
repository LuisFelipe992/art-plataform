import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext';

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const { error: resetError } = await requestPasswordReset(email.trim());
    setSubmitting(false);

    if (resetError) {
      setError(resetError);
      return;
    }
    setSent(true);
  }

  return (
    <main className="auth-shell">
      <section className="card auth-card" aria-labelledby="forgot-title">
        <p className="brand-eyebrow">Ateliê Digital</p>
        <h1 id="forgot-title">Recuperar senha</h1>
        <p className="muted">Enviaremos um link de redefinição para o seu e-mail.</p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
            {error}
          </div>
        )}
        {sent && (
          <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
            Se o e-mail estiver cadastrado, enviamos as instruções de recuperação.
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="forgot-email">E-mail</label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Enviando...' : 'Enviar link de recuperação'}
          </button>
        </form>

        <p className="muted" style={{ marginTop: '1.25rem' }}>
          <Link to="/login">Voltar para login</Link>
        </p>
      </section>
    </main>
  );
}
