import { z } from 'zod';
import type { CSSProperties } from 'react';

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const safeMediaUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || val.startsWith('https://') || val.startsWith('/'),
    'URL de mídia deve usar https:// ou caminho relativo.'
  )
  .transform((val) => (val === '' ? undefined : val))
  .optional();

export const storeThemeConfigSchema = z.object({
  colors: z
    .object({
      primary: hexColorSchema.default('#2d2438'),
      secondary: hexColorSchema.default('#8c5e58'),
      accent: hexColorSchema.default('#c87d55'),
      background: hexColorSchema.default('#faf7f2'),
      surface: hexColorSchema.default('#ffffff'),
      text: hexColorSchema.default('#1f1a24'),
      muted: hexColorSchema.default('#665e6b'),
    })
    .default({}),
  fonts: z
    .object({
      heading: z.enum(['Georgia', 'Playfair Display', 'Lora', 'Merriweather']).default('Georgia'),
      body: z.enum(['system-ui', 'Inter', 'Plus Jakarta Sans', 'DM Sans']).default('system-ui'),
    })
    .default({}),
  radius: z
    .object({
      scale: z.enum(['sharp', 'soft', 'rounded']).default('soft'),
    })
    .default({}),
  button: z
    .object({
      style: z.enum(['solid', 'outline', 'pill']).default('solid'),
    })
    .default({}),
  hero: z
    .object({
      title: z.string().trim().max(120).optional(),
      subtitle: z.string().trim().max(240).optional(),
      banner_url: safeMediaUrlSchema,
    })
    .default({}),
  watermark: z
    .object({
      enabled: z.boolean().default(true),
      text: z.string().trim().max(48).default('ATELIÊ DIGITAL • PRÉVIA'),
      layout: z.enum(['grid', 'center', 'bottom']).default('grid'),
      color: z.enum(['light', 'dark']).default('light'),
      opacity: z.number().min(0.1).max(0.85).default(0.42),
    })
    .default({}),
  logo_url: safeMediaUrlSchema,
  favicon_url: safeMediaUrlSchema,
});

export type StoreThemeConfig = z.infer<typeof storeThemeConfigSchema>;
export type StoreWatermarkConfig = StoreThemeConfig['watermark'];

export function parseStoreThemeConfig(raw: unknown): StoreThemeConfig {
  const result = storeThemeConfigSchema.safeParse(raw ?? {});
  if (result.success) return result.data;
  return storeThemeConfigSchema.parse({});
}

export function themeToCssVars(theme: StoreThemeConfig): CSSProperties {
  const radiusMap = {
    sharp: { sm: '2px', md: '4px', lg: '6px' },
    soft: { sm: '8px', md: '12px', lg: '18px' },
    rounded: { sm: '14px', md: '20px', lg: '28px' },
  };
  const r = radiusMap[theme.radius.scale];

  return {
    ['--color-primary' as string]: theme.colors.primary,
    ['--color-secondary' as string]: theme.colors.secondary,
    ['--color-accent' as string]: theme.colors.accent,
    ['--color-background' as string]: theme.colors.background,
    ['--color-surface' as string]: theme.colors.surface,
    ['--color-text' as string]: theme.colors.text,
    ['--color-muted' as string]: theme.colors.muted,
    ['--font-heading' as string]: `'${theme.fonts.heading}', Georgia, serif`,
    ['--font-body' as string]: `'${theme.fonts.body}', system-ui, sans-serif`,
    ['--radius-sm' as string]: r.sm,
    ['--radius-md' as string]: r.md,
    ['--radius-lg' as string]: r.lg,
  };
}

export function getThemedPrimaryButtonStyle(theme: StoreThemeConfig): CSSProperties {
  if (theme.button.style === 'pill') {
    return { borderRadius: '9999px', background: 'var(--color-primary)', color: '#ffffff' };
  }
  if (theme.button.style === 'outline') {
    return {
      background: 'transparent',
      color: 'var(--color-primary)',
      border: '2px solid var(--color-primary)',
    };
  }
  return { background: 'var(--color-primary)', color: '#ffffff' };
}
