import { describe, it, expect } from 'vitest';
import { computeSha256Hex, detectFileMagicMime, isRenderableImageMime } from '@/modules/admin/fileValidation';

describe('Sprint 3 — Validação de Arquivos por Magic Bytes e Checksum', () => {
  it('identifica PNG real e rejeita SVG disfarçado', async () => {
    const pngBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]);
    const svgBlob = new Blob(['<svg onload="alert(1)"></svg>']);

    expect(await detectFileMagicMime(pngBlob)).toBe('image/png');
    expect(await detectFileMagicMime(svgBlob)).toBe('svg');
  });

  it('identifica PSD (8BPS) e GIF reais corretamente', async () => {
    const psdBlob = new Blob([new Uint8Array([0x38, 0x42, 0x50, 0x53, 0x00, 0x01])]);
    const gifBlob = new Blob([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])]);

    expect(await detectFileMagicMime(psdBlob)).toBe('image/vnd.adobe.photoshop');
    expect(await detectFileMagicMime(gifBlob)).toBe('image/gif');
    expect(isRenderableImageMime('image/gif')).toBe(true);
    expect(isRenderableImageMime('image/vnd.adobe.photoshop')).toBe(false);
  });

  it('calcula SHA-256 determinístico para arquivo', async () => {
    const blob = new Blob(['conteudo-arte-digital']);
    const hash1 = await computeSha256Hex(blob);
    const hash2 = await computeSha256Hex(blob);
    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
  });
});
