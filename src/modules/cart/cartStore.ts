export interface DigitalCartItem {
  productId: string;
  title: string;
  slug: string;
  unitPrice: number;
  currency: string;
  quantity: number;
}

function storageKey(storeId: string): string {
  return `atelie_digital_cart_${storeId}`;
}

export function loadDigitalCart(storeId: string): DigitalCartItem[] {
  try {
    const raw = localStorage.getItem(storageKey(storeId));
    return raw ? (JSON.parse(raw) as DigitalCartItem[]) : [];
  } catch {
    return [];
  }
}

export function addToDigitalCart(storeId: string, item: Omit<DigitalCartItem, 'quantity'>): DigitalCartItem[] {
  const current = loadDigitalCart(storeId);
  const existing = current.find((c) => c.productId === item.productId);
  const next = existing
    ? current.map((c) => (c.productId === item.productId ? { ...c, quantity: c.quantity + 1 } : c))
    : [...current, { ...item, quantity: 1 }];
  localStorage.setItem(storageKey(storeId), JSON.stringify(next));
  return next;
}

export function removeFromDigitalCart(storeId: string, productId: string): DigitalCartItem[] {
  const next = loadDigitalCart(storeId).filter((c) => c.productId !== productId);
  localStorage.setItem(storageKey(storeId), JSON.stringify(next));
  return next;
}

export function clearDigitalCart(storeId: string): void {
  localStorage.removeItem(storageKey(storeId));
}
