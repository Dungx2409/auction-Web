import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

function extractPayload(res) {
  if (!res) return {};
  return res.data && typeof res.data === 'object' ? res.data : res;
}

export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState({});
  const [recaptchaSiteKey, setRecaptchaSiteKey] = useState('');

  const refreshMeta = useCallback(async () => {
    try {
      const res = await api.get('/api/meta');
      const payload = extractPayload(res);
      if (Array.isArray(payload.categories)) {
        setCategories(payload.categories);
      }
      if (payload.settings && typeof payload.settings === 'object') {
        setSettings(payload.settings);
      }
      if (typeof payload.recaptchaSiteKey === 'string') {
        setRecaptchaSiteKey(payload.recaptchaSiteKey);
      }
      return payload;
    } catch {
      return null;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/api/auth/me');
      const payload = extractPayload(res);
      const nextUser = payload.user ?? null;
      setUser(nextUser);
      return nextUser;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      setLoading(true);
      await Promise.allSettled([refreshMeta(), refreshUser()]);
      if (active) {
        setLoading(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [refreshMeta, refreshUser]);

  const login = useCallback(async (credentials) => {
    const res = await api.post('/api/auth/login', credentials);
    const payload = extractPayload(res);
    const loggedInUser = payload.user ?? null;
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setUser(null);
    }
  }, []);

  const isWatching = useCallback(
    (productId) => {
      if (!user || !productId) return false;
      const target = String(productId);
      return Array.isArray(user.watchlistIds) && user.watchlistIds.some((id) => String(id) === target);
    },
    [user]
  );

  const toggleWatchlist = useCallback(
    async (productId) => {
      if (!productId) return { ok: false };
      if (!user) {
        toast.info('Vui lòng đăng nhập để lưu sản phẩm vào danh sách yêu thích.');
        return { ok: false, requiresAuth: true };
      }

      const idStr = String(productId);
      const currentIds = Array.isArray(user.watchlistIds) ? user.watchlistIds.map(String) : [];
      const alreadyWatching = currentIds.includes(idStr);
      const action = alreadyWatching ? 'remove' : 'add';
      const optimisticIds = alreadyWatching
        ? currentIds.filter((id) => id !== idStr)
        : [...currentIds, idStr];

      setUser((prev) => (prev ? { ...prev, watchlistIds: optimisticIds } : prev));

      try {
        const res = await api.post(`/api/products/${idStr}/watchlist`, { action });
        const payload = extractPayload(res);
        if (Array.isArray(payload.watchlistIds)) {
          setUser((prev) => (prev ? { ...prev, watchlistIds: payload.watchlistIds.map(String) } : prev));
        }
        toast.success(
          action === 'add'
            ? 'Đã thêm sản phẩm vào danh sách yêu thích.'
            : 'Đã bỏ sản phẩm khỏi danh sách yêu thích.'
        );
        return { ok: true, isWatching: action === 'add' };
      } catch (err) {
        setUser((prev) => (prev ? { ...prev, watchlistIds: currentIds } : prev));
        toast.error(err?.message || 'Không thể cập nhật danh sách yêu thích.');
        return { ok: false, isWatching: alreadyWatching };
      }
    },
    [user, toast]
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      categories,
      settings,
      recaptchaSiteKey,
      setUser,
      login,
      logout,
      refreshUser,
      refreshMeta,
      toggleWatchlist,
      isWatching,
    }),
    [
      user,
      loading,
      categories,
      settings,
      recaptchaSiteKey,
      login,
      logout,
      refreshUser,
      refreshMeta,
      toggleWatchlist,
      isWatching,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider.');
  }
  return context;
}

export default AuthContext;
