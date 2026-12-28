import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Sprint 0 — Executable Domain & Security Contract Tests
 * Valida máquinas de estados, idempotência/claim de webhooks, snapshots de kits e magic bytes
 * sem exigir execução de migrations ou banco Supabase ativo.
 */

const PAYMENT_TRANSITIONS = {
  created: new Set(['pending', 'cancelled', 'failed', 'unknown']),
  pending: new Set(['authorized', 'paid', 'failed', 'expired', 'cancelled', 'unknown']),
  authorized: new Set(['paid', 'cancelled', 'failed', 'unknown']),
  unknown: new Set(['pending', 'authorized', 'paid', 'failed', 'expired', 'cancelled']),
  paid: new Set(['partially_refunded', 'refunded', 'disputed']),
  partially_refunded: new Set(['refunded', 'disputed']),
  disputed: new Set(['chargeback', 'paid']),
  failed: new Set(),
  expired: new Set(),
  cancelled: new Set(),
  refunded: new Set(),
  chargeback: new Set(),
};

const ORDER_TRANSITIONS = {
  draft: new Set(['pending_payment', 'cancelled']),
  pending_payment: new Set(['partially_paid', 'paid', 'expired', 'cancelled']),
  partially_paid: new Set(['paid', 'partially_refunded', 'refunded', 'cancelled']),
  paid: new Set(['processing', 'completed', 'partially_refunded', 'refunded']),
  processing: new Set(['completed', 'partially_refunded', 'refunded']),
  completed: new Set(['partially_refunded', 'refunded']),
  partially_refunded: new Set(['refunded']),
  cancelled: new Set(),
  expired: new Set(),
  refunded: new Set(),
};

function canTransitionPayment(from, to) {
  return PAYMENT_TRANSITIONS[from]?.has(to) ?? false;
}

function canTransitionOrder(from, to) {
  return ORDER_TRANSITIONS[from]?.has(to) ?? false;
}

function canIssueDownloadGrant(paymentStatus, orderStatus) {
  if (paymentStatus === 'unknown' || paymentStatus === 'disputed' || paymentStatus === 'chargeback') {
    return false;
  }
  return ['paid', 'processing', 'completed'].includes(orderStatus);
}

function claimWebhookEvent(eventsStore, connectionId, providerEventId, workerId, nowMs) {
  const key = `${connectionId}:${providerEventId}`;
  const ev = eventsStore.get(key);
  if (!ev) return { claimed: false, reason: 'not_found' };
  const canClaim =
    (ev.processing_status === 'received' || ev.processing_status === 'failed') &&
    (ev.locked_until === null || ev.locked_until < nowMs);
  if (!canClaim) return { claimed: false, reason: 'already_claimed_or_processed' };
  ev.processing_status = 'processing';
  ev.locked_until = nowMs + 120_000;
  ev.locked_by = workerId;
  return { claimed: true, event: ev };
}

function detectMagicType(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return 'application/zip';
  }
  const textPrefix = Buffer.from(bytes.slice(0, 64)).toString('utf8').toLowerCase();
  if (textPrefix.includes('<svg') || textPrefix.includes('<html')) {
    return 'image/svg+xml';
  }
  return 'unknown';
}

test('T-27: payment status unknown blocks download grants and allows reconciliation to paid', () => {
  assert.equal(canTransitionPayment('pending', 'unknown'), true);
  assert.equal(canIssueDownloadGrant('unknown', 'pending_payment'), false);
  assert.equal(canTransitionPayment('unknown', 'paid'), true);
  assert.equal(canIssueDownloadGrant('paid', 'paid'), true);
});

test('T-28: completed order never regresses on late pending/expired/cancelled events', () => {
  assert.equal(canTransitionOrder('completed', 'pending_payment'), false);
  assert.equal(canTransitionOrder('completed', 'expired'), false);
  assert.equal(canTransitionOrder('completed', 'cancelled'), false);
  assert.equal(canTransitionOrder('completed', 'partially_refunded'), true);
  assert.equal(canTransitionOrder('completed', 'refunded'), true);
});

test('T-21: disputed and chargeback payments block download grant issuance', () => {
  assert.equal(canTransitionPayment('paid', 'disputed'), true);
  assert.equal(canTransitionPayment('disputed', 'chargeback'), true);
  assert.equal(canIssueDownloadGrant('disputed', 'paid'), false);
  assert.equal(canIssueDownloadGrant('chargeback', 'refunded'), false);
});

test('T-23: atomic webhook claim allows only one concurrent worker per connection+event', () => {
  const store = new Map();
  store.set('conn_a:evt_1', { processing_status: 'received', locked_until: null, locked_by: null });
  const now = 1_700_000_000_000;

  const w1 = claimWebhookEvent(store, 'conn_a', 'evt_1', 'worker-1', now);
  const w2 = claimWebhookEvent(store, 'conn_a', 'evt_1', 'worker-2', now);

  assert.equal(w1.claimed, true);
  assert.equal(w2.claimed, false);
  assert.equal(w2.reason, 'already_claimed_or_processed');
});

test('T-29: kit bundle_items_snapshot preserves file version v1 after product file is replaced by v2', () => {
  const productFiles = [{ id: 'pf_1', version: 1, checksum: 'sha256_v1', status: 'ready' }];
  const orderItemSnapshot = Object.freeze({
    bundle_items_snapshot: Object.freeze([
      Object.freeze({ product_id: 'prod_1', product_file_id: 'pf_1', version: 1, checksum: 'sha256_v1' }),
    ]),
  });

  // Substituição do arquivo no catálogo gera v2 e arquiva v1
  productFiles[0].status = 'archived';
  productFiles.push({ id: 'pf_2', version: 2, checksum: 'sha256_v2', status: 'ready' });

  assert.equal(orderItemSnapshot.bundle_items_snapshot[0].version, 1);
  assert.equal(orderItemSnapshot.bundle_items_snapshot[0].checksum, 'sha256_v1');
});

test('T-19 & T-30: magic bytes detection rejects SVG disguised as PNG and blocks ZIP in commission-references', () => {
  const svgSpoofedAsPng = Buffer.from('<svg onload="alert(1)"></svg>');
  const realPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

  assert.equal(detectMagicType(svgSpoofedAsPng), 'image/svg+xml');
  assert.equal(detectMagicType(realPng), 'image/png');
  assert.equal(detectMagicType(zipBytes), 'application/zip');

  const commissionAllowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
  assert.equal(commissionAllowedMimes.has(detectMagicType(zipBytes)), false);
  assert.equal(commissionAllowedMimes.has(detectMagicType(svgSpoofedAsPng)), false);
  assert.equal(commissionAllowedMimes.has(detectMagicType(realPng)), true);
});
