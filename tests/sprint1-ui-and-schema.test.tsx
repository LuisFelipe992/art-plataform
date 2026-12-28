import { describe, it, expect } from 'vitest';
import { createStoreSchema } from '@/modules/stores/storeService';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@/modules/auth/AuthContext';
import { LoginPage } from '@/modules/auth/LoginPage';

describe('Sprint 1 — Validação de Schemas e Interface Inicial', () => {
  it('valida criação de loja com nome e slug válidos', () => {
    const parsed = createStoreSchema.parse({
      name: 'Estúdio Aurora',
      slug: 'estudio-aurora',
      description: 'Artes digitais autorais',
    });
    expect(parsed.slug).toBe('estudio-aurora');
  });

  it('rejeita slug inválido com espaços ou caracteres especiais', () => {
    expect(() =>
      createStoreSchema.parse({
        name: 'Loja Teste',
        slug: 'Loja Inválida!',
      })
    ).toThrow();
  });

  it('renderiza tela de login com campos acessíveis e links de cadastro/recuperação', () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(screen.getByRole('heading', { name: /entrar na plataforma/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/senha/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /criar cadastro/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /esqueci minha senha/i })).toBeInTheDocument();
  });
});
