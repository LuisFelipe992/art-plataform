import { describe, it, expect } from 'vitest';
import { parseStoreThemeConfig, themeToCssVars } from '@/modules/storefront/themeSchema';

describe('Sprint 2 — Tema Dinâmico e Tokens Seguros', () => {
  it('aplica tokens válidos e mapeia para CSS custom properties', () => {
    const parsed = parseStoreThemeConfig({
      colors: {
        primary: '#112233',
        secondary: '#445566',
        accent: '#aa3311',
        background: '#ffffff',
        surface: '#f8f8f8',
        text: '#101010',
        muted: '#555555',
      },
      fonts: { heading: 'Playfair Display', body: 'Inter' },
      radius: { scale: 'rounded' },
      button: { style: 'pill' },
      hero: { title: 'Ateliê Teste' },
      logo_url: 'https://cdn.example.com/logo.png',
    });

    const vars = themeToCssVars(parsed) as Record<string, string>;
    expect(vars['--color-primary']).toBe('#112233');
    expect(vars['--radius-md']).toBe('20px');
  });

  it('rejeita URLs inseguras (javascript:) e CSS inválido retornando fallback seguro', () => {
    const parsed = parseStoreThemeConfig({
      colors: { primary: 'expression(alert(1))' },
      logo_url: 'javascript:alert(1)',
    });

    expect(parsed.colors.primary).toBe('#2d2438');
    expect(parsed.logo_url).toBeUndefined();
  });

  it('valida configuração customizável de marca d agua com fallback seguro', () => {
    const parsed = parseStoreThemeConfig({
      watermark: {
        enabled: true,
        text: 'ESTÚDIO FELPS • PRÉVIA',
        layout: 'bottom',
        color: 'dark',
        opacity: 0.65,
      },
    });
    expect(parsed.watermark.text).toBe('ESTÚDIO FELPS • PRÉVIA');
    expect(parsed.watermark.layout).toBe('bottom');
    expect(parsed.watermark.color).toBe('dark');
    expect(parsed.watermark.opacity).toBe(0.65);

    const defaults = parseStoreThemeConfig({});
    expect(defaults.watermark.enabled).toBe(true);
    expect(defaults.watermark.layout).toBe('grid');
  });
});
