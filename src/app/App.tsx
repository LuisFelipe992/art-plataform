import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { AuthProvider } from '@/modules/auth/AuthContext';
import { ProtectedRoute } from '@/modules/auth/ProtectedRoute';

const LoginPage = lazy(() => import('@/modules/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('@/modules/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  import('@/modules/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const DashboardPage = lazy(() => import('@/modules/stores/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const StorefrontLayout = lazy(() =>
  import('@/modules/storefront/StorefrontLayout').then((m) => ({ default: m.StorefrontLayout }))
);
const StoreHomePage = lazy(() =>
  import('@/modules/storefront/StoreHomePage').then((m) => ({ default: m.StoreHomePage }))
);
const StoreCatalogPage = lazy(() =>
  import('@/modules/storefront/StoreCatalogPage').then((m) => ({ default: m.StoreCatalogPage }))
);
const StoreProductDetailPage = lazy(() =>
  import('@/modules/storefront/StoreProductDetailPage').then((m) => ({ default: m.StoreProductDetailPage }))
);
const StoreLegalPage = lazy(() =>
  import('@/modules/storefront/StoreLegalPage').then((m) => ({ default: m.StoreLegalPage }))
);
const CheckoutPage = lazy(() =>
  import('@/modules/checkout/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const OrderStatusPage = lazy(() =>
  import('@/modules/checkout/OrderStatusPage').then((m) => ({ default: m.OrderStatusPage }))
);
const MyOrdersPage = lazy(() =>
  import('@/modules/checkout/MyOrdersPage').then((m) => ({ default: m.MyOrdersPage }))
);
const StoreCommissionsPage = lazy(() =>
  import('@/modules/commissions/StoreCommissionsPage').then((m) => ({ default: m.StoreCommissionsPage }))
);
const CommissionDetailPage = lazy(() =>
  import('@/modules/commissions/CommissionDetailPage').then((m) => ({ default: m.CommissionDetailPage }))
);

function RouteFallback() {
  return (
    <main className="auth-shell" aria-busy="true">
      <p className="muted">Carregando...</p>
    </main>
  );
}

export function App() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        void CapacitorApp.exitApp();
      }
    });
    return () => {
      void listenerPromise.then((h) => h.remove());
    };
  }, []);

  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />

            <Route path="/loja/:slug" element={<StorefrontLayout />}>
              <Route index element={<StoreHomePage />} />
              <Route path="catalogo" element={<StoreCatalogPage />} />
              <Route path="kits" element={<StoreCatalogPage forcedType="bundle" />} />
              <Route path="produto/:productSlug" element={<StoreProductDetailPage />} />
              <Route path="politicas" element={<StoreLegalPage />} />
              <Route path="carrinho" element={<CheckoutPage />} />
              <Route path="pedido/:orderId" element={<OrderStatusPage />} />
              <Route path="meus-pedidos" element={<MyOrdersPage />} />
              <Route path="encomendas" element={<StoreCommissionsPage />} />
              <Route path="encomenda/:requestId" element={<CommissionDetailPage />} />
            </Route>

            <Route path="/" element={<Navigate to="/loja/felps" replace />} />
            <Route path="*" element={<Navigate to="/loja/felps" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
