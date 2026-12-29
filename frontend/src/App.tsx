import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { IS_DEMO } from './api/client';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { FiltersProvider, useSession } from './lib/session';
import Login from './pages/Login';
import Overview from './pages/Overview';

const Products = lazy(() => import('./pages/Products'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const Sales = lazy(() => import('./pages/Sales'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerDetail = lazy(() => import('./pages/CustomerDetail'));
const Stock = lazy(() => import('./pages/Stock'));
const Profile = lazy(() => import('./pages/Profile'));
const Brands = lazy(() => import('./pages/admin/Brands'));
const Users = lazy(() => import('./pages/admin/Users'));
const Fees = lazy(() => import('./pages/admin/Fees'));
const Sync = lazy(() => import('./pages/admin/Sync'));

function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useSession();
  return me?.user.role === 'admin' ? <>{children}</> : <Navigate to="/" replace />;
}

function AppRoutes() {
  const { me, loading } = useSession();
  if (loading) return <Spinner />;
  if (!me) return <Login />;
  return (
    <FiltersProvider>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            <Route path="productos" element={<Products />} />
            <Route path="productos/:id" element={<ProductDetail />} />
            <Route path="ventas" element={<Sales />} />
            <Route path="clientes" element={<Customers />} />
            <Route path="clientes/:code" element={<CustomerDetail />} />
            <Route path="inventario" element={<Stock />} />
            <Route path="perfil" element={<Profile />} />
            <Route path="admin/marcas" element={<AdminOnly><Brands /></AdminOnly>} />
            <Route path="admin/usuarios" element={<AdminOnly><Users /></AdminOnly>} />
            <Route path="admin/gastos" element={<AdminOnly><Fees /></AdminOnly>} />
            <Route path="admin/sync" element={<AdminOnly><Sync /></AdminOnly>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </FiltersProvider>
  );
}

export default function App() {
  // En el prototipo (dentro de un visor) se navega en memoria; en producción, con URLs reales.
  const Router = IS_DEMO ? MemoryRouter : BrowserRouter;
  return (
    <Router>
      <AppRoutes />
    </Router>
  );
}
