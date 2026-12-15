import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { MainLayout } from './components/MainLayout';

import HomePage from './pages/storefront/HomePage';
import CatalogPage from './pages/storefront/CatalogPage';
import ProductDetailPage from './pages/storefront/ProductDetailPage';
import OrderFulfillmentPage from './pages/storefront/OrderFulfillmentPage';
import UserRatingsPage from './pages/storefront/UserRatingsPage';

import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';

import AccountLayout from './pages/account/AccountLayout';
import ProfileSection from './pages/account/ProfileSection';
import SecuritySection from './pages/account/SecuritySection';
import WatchlistSection from './pages/account/WatchlistSection';
import BiddingWinsSection from './pages/account/BiddingWinsSection';
import SellerConsoleSection from './pages/account/SellerConsoleSection';

import AdminLayout from './pages/admin/AdminLayout';
import AdminConsolePage from './pages/admin/AdminConsolePage';
import AdminAccountPage from './pages/admin/AdminAccountPage';

import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Dedicated Back-Office Admin Dashboard (separate from storefront Navbar/Footer) */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="/admin/overview" replace />} />
              <Route path="overview" element={<AdminConsolePage section="overview" />} />
              <Route path="categories" element={<AdminConsolePage section="categories" />} />
              <Route path="products" element={<AdminConsolePage section="products" />} />
              <Route path="users" element={<AdminConsolePage section="users" />} />
              <Route path="upgrades" element={<AdminConsolePage section="upgrades" />} />
              <Route path="settings" element={<AdminConsolePage section="settings" />} />
              <Route path="account" element={<AdminAccountPage />} />
              <Route path="*" element={<Navigate to="/admin/overview" replace />} />
            </Route>

            {/* Public Storefront & Bidder/Seller Workspace */}
            <Route element={<MainLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<CatalogPage />} />
              <Route path="/products" element={<CatalogPage />} />
              <Route path="/products/category/:categoryId" element={<CatalogPage />} />
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/orders/product/:productId" element={<OrderFulfillmentPage />} />
              <Route path="/orders/:orderId" element={<OrderFulfillmentPage />} />
              <Route path="/users/:id/ratings" element={<UserRatingsPage />} />

              <Route path="/login" element={<LoginPage />} />
              <Route path="/auth/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/auth/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />

              <Route path="/account" element={<AccountLayout />}>
                <Route index element={<Navigate to="/account/profile" replace />} />
                <Route path="profile" element={<ProfileSection />} />
                <Route path="security" element={<SecuritySection />} />
                <Route path="watchlist" element={<WatchlistSection />} />
                <Route path="bidding" element={<BiddingWinsSection />} />
                <Route path="seller" element={<SellerConsoleSection />} />
                <Route path="products" element={<Navigate to="/account/seller" replace />} />
                <Route path="admin" element={<Navigate to="/admin/overview" replace />} />
              </Route>

              <Route path="/seller" element={<Navigate to="/account/seller" replace />} />

              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
