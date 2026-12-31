import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { signIn, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    const { error: authError } = await signIn(email.trim(), password);
    setSubmitting(false);

    if (authError) {
      setError(authError);
      return;
    }

    navigate('/dashboard', { replace: true });
  }

  return (
    <main className="auth-shell">
      <section className="card auth-card" aria-labelledby="login-title">
        <p className="brand-eyebrow">Ateliê Digital</p>
        <h1 id="login-title">Entrar na plataforma</h1>
        <p className="muted">Acesse seu painel para gerenciar sua loja e identidade.</p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
            {error}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="login-email">E-mail</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@atelie.com.br"
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Senha</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        <p className="muted" style={{ marginTop: '1.25rem' }}>
          <Link to="/forgot-password">Esqueci minha senha</Link>
        </p>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          Ainda não tem conta? <Link to="/register">Criar cadastro</Link>
        </p>
      </section>
    </main>
  );
}
