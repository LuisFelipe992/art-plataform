import { describe, it, expect } from 'vitest';
import {
  COMMISSION_STATUS_LABELS,
  createCommissionServiceSchema,
} from '@/modules/commissions/commissionService';

describe('Sprint 5 — Serviços de Encomendas e Estados', () => {
  it('valida criação de serviço sob orçamento e preço fixo', () => {
    const validQuote = createCommissionServiceSchema.parse({
      store_id: '11111111-1111-4111-8111-111111111111',
      title: 'Retrato Digital Autoral',
      description: 'Ilustração personalizada em alta resolução',
      pricing_mode: 'quote',
      included_revisions: 2,
      estimated_days: 7,
    });
    expect(validQuote.pricing_mode).toBe('quote');

    const validFixed = createCommissionServiceSchema.parse({
      store_id: '11111111-1111-4111-8111-111111111111',
      title: 'Ícone Minimalista',
      pricing_mode: 'fixed',
      fixed_price: 120,
      included_revisions: 1,
      estimated_days: 3,
    });
    expect(validFixed.fixed_price).toBe(120);
  });

  it('mapeia todos os estados do ciclo de encomenda em português', () => {
    expect(COMMISSION_STATUS_LABELS.requested).toBeTruthy();
    expect(COMMISSION_STATUS_LABELS.awaiting_acceptance).toBeTruthy();
    expect(COMMISSION_STATUS_LABELS.awaiting_payment).toBeTruthy();
    expect(COMMISSION_STATUS_LABELS.in_production).toBeTruthy();
    expect(COMMISSION_STATUS_LABELS.delivered).toBeTruthy();
    expect(COMMISSION_STATUS_LABELS.completed).toBeTruthy();
  });
});
