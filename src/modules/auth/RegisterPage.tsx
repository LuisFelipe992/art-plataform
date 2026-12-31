import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export function RegisterPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    const { error: signUpError, needsEmailConfirmation } = await signUp(email.trim(), password, displayName);
    setSubmitting(false);

    if (signUpError) {
      setError(signUpError);
      return;
    }

    if (needsEmailConfirmation) {
      setSuccess(
        'Conta criada! Enviamos um e-mail de confirmação com link direto para este site. Clique no link do e-mail para ativar sua conta.'
      );
    } else {
      setSuccess('Conta criada! Redirecionando para o painel...');
      setTimeout(() => navigate('/dashboard', { replace: true }), 600);
    }
  }

  return (
    <main className="auth-shell">
      <section className="card auth-card" aria-labelledby="register-title">
        <p className="brand-eyebrow">Ateliê Digital</p>
        <h1 id="register-title">Criar conta</h1>
        <p className="muted">Comece configurando seu perfil e sua primeira loja.</p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginTop: '1rem' }}>
            {error}
          </div>
        )}
        {success && (
          <div className="alert alert-success" role="status" style={{ marginTop: '1rem' }}>
            {success}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="register-name">Nome de exibição</label>
            <input
              id="register-name"
              type="text"
              required
              minLength={2}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Seu nome ou nome artístico"
            />
          </div>

          <div className="field">
            <label htmlFor="register-email">E-mail</label>
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@atelie.com.br"
            />
          </div>

          <div className="field">
            <label htmlFor="register-password">Senha</label>
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Criando conta...' : 'Cadastrar'}
          </button>
        </form>

        <p className="muted" style={{ marginTop: '1.25rem' }}>
          Já possui conta? <Link to="/login">Voltar para login</Link>
        </p>
      </section>
    </main>
  );
}
