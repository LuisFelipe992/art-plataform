export interface RecentOrderEntry {
  orderId: string;
  orderNumber: string;
  guestToken: string;
  createdAt: string;
}

function key(storeId: string): string {
  return `atelie_recent_orders_${storeId}`;
}

export function loadRecentOrders(storeId: string): RecentOrderEntry[] {
  try {
    const raw = localStorage.getItem(key(storeId));
    return raw ? (JSON.parse(raw) as RecentOrderEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentOrder(storeId: string, entry: RecentOrderEntry): void {
  const current = loadRecentOrders(storeId).filter((o) => o.orderId !== entry.orderId);
  const next = [entry, ...current].slice(0, 20);
  localStorage.setItem(key(storeId), JSON.stringify(next));
}
