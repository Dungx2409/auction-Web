import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FolderTree,
  KeyRound,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Timer,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate, formatRating, resolveImageUrl } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

const PRODUCT_STATUS_LABELS = {
  active: { label: 'Đang hoạt động', cls: 'border-emerald-200 bg-emerald-50 text-[#15803D]' },
  ended: { label: 'Đã kết thúc', cls: 'border-slate-200 bg-slate-100 text-[#475569]' },
  removed: { label: 'Đã gỡ bỏ', cls: 'border-red-200 bg-red-50 text-[#B91C1C]' },
  draft: { label: 'Bản nháp', cls: 'border-amber-200 bg-amber-50 text-[#B45309]' },
};

const ROLE_BADGES = {
  admin: { label: 'Quản trị', cls: 'border-slate-300 bg-[#12161F] text-white' },
  seller: { label: 'Người bán', cls: 'border-blue-200 bg-blue-50 text-[#1D4ED8]' },
  bidder: { label: 'Người đấu giá', cls: 'border-slate-200 bg-[#F8F9FA] text-[#475569]' },
};

function formatSimulatedClock(baseMinutesFromMidnight) {
  const normalized = ((baseMinutesFromMidnight % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function AdminConsolePage({ section = 'overview' }) {
  const { user, refreshMeta } = useAuth();
  const toast = useToast();
  const outletCtx = useOutletContext() || {};
  const refreshAdminBadges = outletCtx.refreshAdminBadges;

  const isAdmin = useMemo(() => {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase();
    const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r).toLowerCase()) : [];
    return role === 'admin' || roles.includes('admin');
  }, [user]);

  // Overview + settings state
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overview, setOverview] = useState({
    stats: {
      totalUsers: 0,
      totalProducts: 0,
      activeProducts: 0,
      endedProducts: 0,
      removedProducts: 0,
      totalCategories: 0,
      pendingUpgrades: 0,
    },
    userCounts: { total: 0, bidder: 0, seller: 0, admin: 0, active: 0, banned: 0 },
    recentProducts: [],
    upgradeRequests: [],
    categoriesForAdmin: [],
    parentCategories: [],
    settings: { autoExtend: { triggerMinutes: 5, extendMinutes: 5 } },
  });
  const [triggerMinutes, setTriggerMinutes] = useState(5);
  const [extendMinutes, setExtendMinutes] = useState(5);
  const [savingSettings, setSavingSettings] = useState(false);

  // Categories state
  const [categoriesList, setCategoriesList] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);
  const [catLoading, setCatLoading] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', parentId: '', description: '' });
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catError, setCatError] = useState('');
  const [deleteCatTarget, setDeleteCatTarget] = useState(null);
  const [deleteCatBusy, setDeleteCatBusy] = useState(false);

  // Products state
  const [prodQuery, setProdQuery] = useState('');
  const [prodSearchInput, setProdSearchInput] = useState('');
  const [prodStatus, setProdStatus] = useState('all');
  const [prodPage, setProdPage] = useState(1);
  const [prodData, setProdData] = useState({ products: [], total: 0, totalPages: 1 });
  const [prodLoading, setProdLoading] = useState(false);
  const [removeProdTarget, setRemoveProdTarget] = useState(null);
  const [prodActionBusy, setProdActionBusy] = useState(false);

  // Users state
  const [userSearchInput, setUserSearchInput] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [userRole, setUserRole] = useState('all');
  const [userStatus, setUserStatus] = useState('all');
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userProductsModal, setUserProductsModal] = useState(null); // { user, loading, sellerProducts, biddingProducts }
  const [userConfirmAction, setUserConfirmAction] = useState(null); // { type: 'ban'|'unban'|'reset', user }
  const [userActionBusy, setUserActionBusy] = useState(false);

  // Upgrade requests state
  const [upgradeFilter, setUpgradeFilter] = useState('pending');
  const [upgradeData, setUpgradeData] = useState({
    requests: [],
    counts: { pending: 0, approved: 0, rejected: 0, total: 0 },
  });
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  const [upgradeNotes, setUpgradeNotes] = useState({});
  const [upgradeBusyId, setUpgradeBusyId] = useState(null);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) {
      setOverviewLoading(false);
      return;
    }
    setOverviewLoading(true);
    try {
      const res = await api.get('/api/admin/overview');
      const nextSettings = res.settings || { autoExtend: { triggerMinutes: 5, extendMinutes: 5 } };
      setOverview({
        stats: res.stats || {},
        userCounts: res.userCounts || {},
        recentProducts: Array.isArray(res.recentProducts) ? res.recentProducts : [],
        upgradeRequests: Array.isArray(res.upgradeRequests) ? res.upgradeRequests : [],
        categoriesForAdmin: Array.isArray(res.categoriesForAdmin) ? res.categoriesForAdmin : [],
        parentCategories: Array.isArray(res.parentCategories) ? res.parentCategories : [],
        settings: nextSettings,
      });
      setCategoriesList(Array.isArray(res.categoriesForAdmin) ? res.categoriesForAdmin : []);
      setParentCategories(Array.isArray(res.parentCategories) ? res.parentCategories : []);
      const autoExt = nextSettings?.autoExtend || {};
      if (autoExt.triggerMinutes != null) setTriggerMinutes(Number(autoExt.triggerMinutes));
      if (autoExt.extendMinutes != null) setExtendMinutes(Number(autoExt.extendMinutes));
    } catch (err) {
      toast.error(err?.message || 'Không thể tải tổng quan quản trị.');
    } finally {
      setOverviewLoading(false);
    }
  }, [isAdmin, toast]);

  const loadCategories = useCallback(async () => {
    if (!isAdmin) return;
    setCatLoading(true);
    try {
      const res = await api.get('/api/admin/categories');
      setCategoriesList(Array.isArray(res.categories) ? res.categories : []);
      setParentCategories(Array.isArray(res.parentCategories) ? res.parentCategories : []);
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh mục.');
    } finally {
      setCatLoading(false);
    }
  }, [isAdmin, toast]);

  const loadProducts = useCallback(async () => {
    if (!isAdmin) return;
    setProdLoading(true);
    try {
      const res = await api.get('/api/admin/products', {
        q: prodQuery || undefined,
        status: prodStatus,
        page: prodPage,
        limit: 12,
      });
      setProdData({
        products: Array.isArray(res.products) ? res.products : [],
        total: Number(res.total || 0),
        totalPages: Number(res.totalPages || 1),
      });
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách sản phẩm.');
    } finally {
      setProdLoading(false);
    }
  }, [isAdmin, prodQuery, prodStatus, prodPage, toast]);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    try {
      const res = await api.get('/api/admin/users', {
        q: userQuery || undefined,
        role: userRole,
        status: userStatus,
      });
      setUsersList(Array.isArray(res.users) ? res.users : []);
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách người dùng.');
    } finally {
      setUsersLoading(false);
    }
  }, [isAdmin, userQuery, userRole, userStatus, toast]);

  const loadUpgradeRequests = useCallback(async () => {
    if (!isAdmin) return;
    setUpgradeLoading(true);
    try {
      const res = await api.get('/api/admin/upgrade-requests', {
        status: upgradeFilter,
        limit: 100,
      });
      setUpgradeData({
        requests: Array.isArray(res.requests) ? res.requests : [],
        counts: res.counts || { pending: 0, approved: 0, rejected: 0, total: 0 },
      });
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách yêu cầu nâng cấp.');
    } finally {
      setUpgradeLoading(false);
    }
  }, [isAdmin, upgradeFilter, toast]);

  useEffect(() => {
    if (!isAdmin) return;
    if (section === 'overview' || section === 'settings') {
      loadOverview();
    } else if (section === 'categories') {
      loadCategories();
    } else if (section === 'products') {
      loadProducts();
    } else if (section === 'users') {
      loadUsers();
    } else if (section === 'upgrades') {
      loadUpgradeRequests();
    }
  }, [
    section,
    isAdmin,
    loadOverview,
    loadCategories,
    loadProducts,
    loadUsers,
    loadUpgradeRequests,
  ]);

  // Settings submit
  const handleSaveSettings = async (event) => {
    event.preventDefault();
    const trig = Number(triggerMinutes);
    const ext = Number(extendMinutes);
    if (!Number.isInteger(trig) || trig < 1 || trig > 120) {
      toast.error('Thời gian kích hoạt phải là số nguyên từ 1 đến 120 phút.');
      return;
    }
    if (!Number.isInteger(ext) || ext < 1 || ext > 120) {
      toast.error('Thời gian gia hạn thêm phải là số nguyên từ 1 đến 120 phút.');
      return;
    }

    setSavingSettings(true);
    try {
      await api.patch('/api/admin/settings', { triggerMinutes: trig, extendMinutes: ext });
      await Promise.all([refreshMeta(), loadOverview()]);
      toast.success('Đã lưu cấu hình tự động gia hạn toàn sàn.');
    } catch (err) {
      toast.error(err?.message || 'Không thể cập nhật cấu hình.');
    } finally {
      setSavingSettings(false);
    }
  };

  // Category CRUD handlers
  const openCreateCategory = (defaultParentId = '') => {
    setEditingCat(null);
    setCatError('');
    setCatForm({
      name: '',
      parentId: defaultParentId ? String(defaultParentId) : '',
      description: '',
    });
    setCatModalOpen(true);
  };

  const openEditCategory = (cat) => {
    setEditingCat(cat);
    setCatError('');
    setCatForm({
      name: cat.name || '',
      parentId: cat.parentId ? String(cat.parentId) : '',
      description: cat.description || '',
    });
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (event) => {
    event.preventDefault();
    setCatError('');

    const trimmedName = catForm.name.trim();
    if (trimmedName.length < 2) {
      setCatError('Tên danh mục cần tối thiểu 2 ký tự.');
      return;
    }

    setCatSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        parentId: catForm.parentId ? Number(catForm.parentId) : null,
        description: catForm.description.trim(),
      };

      if (editingCat) {
        await api.put(`/api/admin/categories/${editingCat.id}`, payload);
        toast.success('Đã cập nhật danh mục.');
      } else {
        await api.post('/api/admin/categories', payload);
        toast.success('Đã thêm danh mục mới.');
      }

      setCatModalOpen(false);
      await Promise.all([loadCategories(), loadOverview(), refreshMeta()]);
    } catch (err) {
      setCatError(err?.message || 'Không thể lưu danh mục.');
    } finally {
      setCatSubmitting(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteCatTarget) return;
    setDeleteCatBusy(true);
    try {
      const res = await api.delete(`/api/admin/categories/${deleteCatTarget.id}`);
      toast.success(res?.message || 'Đã xóa danh mục.');
      setDeleteCatTarget(null);
      await Promise.all([loadCategories(), loadOverview(), refreshMeta()]);
    } catch (err) {
      toast.error(err?.message || 'Không thể xóa danh mục.');
    } finally {
      setDeleteCatBusy(false);
    }
  };

  // Product remove / restore
  const handleConfirmRemoveProduct = async () => {
    if (!removeProdTarget) return;
    setProdActionBusy(true);
    try {
      await api.post(`/api/admin/products/${removeProdTarget.id}/remove`);
      toast.success('Đã gỡ bỏ sản phẩm khỏi hệ thống.');
      setRemoveProdTarget(null);
      await Promise.all([loadProducts(), loadOverview()]);
    } catch (err) {
      toast.error(err?.message || 'Không thể gỡ bỏ sản phẩm.');
    } finally {
      setProdActionBusy(false);
    }
  };

  const handleRestoreProduct = async (productId) => {
    setProdActionBusy(true);
    try {
      await api.post(`/api/admin/products/${productId}/restore`, { status: 'active' });
      toast.success('Đã khôi phục sản phẩm.');
      await Promise.all([loadProducts(), loadOverview()]);
    } catch (err) {
      toast.error(err?.message || 'Không thể khôi phục sản phẩm.');
    } finally {
      setProdActionBusy(false);
    }
  };

  // User actions
  const openUserProducts = async (targetUser) => {
    setUserProductsModal({
      user: targetUser,
      loading: true,
      sellerProducts: [],
      biddingProducts: [],
    });
    try {
      const res = await api.get(`/api/admin/users/${targetUser.id}/products`);
      setUserProductsModal({
        user: res.user || targetUser,
        loading: false,
        sellerProducts: Array.isArray(res.sellerProducts) ? res.sellerProducts : [],
        biddingProducts: Array.isArray(res.biddingProducts) ? res.biddingProducts : [],
      });
    } catch (err) {
      toast.error(err?.message || 'Không thể tải danh sách sản phẩm của người dùng.');
      setUserProductsModal(null);
    }
  };

  const handleConfirmUserAction = async () => {
    if (!userConfirmAction) return;
    const { type, user: target } = userConfirmAction;
    setUserActionBusy(true);
    try {
      if (type === 'ban') {
        const res = await api.post(`/api/admin/users/${target.id}/ban`);
        toast.success(res?.message || `Đã khóa tài khoản ${target.name}.`);
      } else if (type === 'unban') {
        const res = await api.post(`/api/admin/users/${target.id}/unban`);
        toast.success(res?.message || `Đã mở khóa tài khoản ${target.name}.`);
      } else if (type === 'reset') {
        const res = await api.post(`/api/admin/users/${target.id}/reset-password`);
        toast.success(res?.message || `Đã đặt lại mật khẩu cho ${target.name}.`);
      }
      setUserConfirmAction(null);
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (err) {
      toast.error(err?.message || 'Thao tác không thành công.');
    } finally {
      setUserActionBusy(false);
    }
  };

  // Upgrade requests approve / reject
  const handleUpgradeDecision = async (reqId, decision) => {
    setUpgradeBusyId(reqId);
    try {
      const note = (upgradeNotes[reqId] || '').trim();
      const res = await api.post(`/api/admin/upgrade-requests/${reqId}/${decision}`, { note });
      toast.success(
        res?.message ||
          (decision === 'approve'
            ? 'Đã phê duyệt yêu cầu nâng cấp.'
            : 'Đã từ chối yêu cầu nâng cấp.')
      );
      await Promise.all([
        loadUpgradeRequests(),
        loadOverview(),
        refreshAdminBadges ? refreshAdminBadges() : Promise.resolve(),
      ]);
    } catch (err) {
      toast.error(err?.message || 'Không thể xử lý yêu cầu nâng cấp.');
    } finally {
      setUpgradeBusyId(null);
    }
  };

  const pendingUpgradePreview = useMemo(() => {
    return (overview.upgradeRequests || [])
      .filter((req) => String(req.status || '').toLowerCase() === 'pending')
      .slice(0, 5);
  }, [overview.upgradeRequests]);

  if (!isAdmin) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-[#B91C1C]">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-[#12161F]">
          403 — Không có quyền truy cập quản trị
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#475569]">
          Khu vực này chỉ dành cho quản trị viên hệ thống AtelierBid.
        </p>
        <div className="mt-5">
          <Link
            to="/"
            className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B]"
          >
            Quay lại sàn đấu giá
          </Link>
        </div>
      </div>
    );
  }

  // Live simulation numbers for Settings section
  const simTrigger = Math.min(120, Math.max(1, Number.isFinite(Number(triggerMinutes)) ? Math.round(Number(triggerMinutes)) : 5));
  const simExtend = Math.min(120, Math.max(1, Number.isFinite(Number(extendMinutes)) ? Math.round(Number(extendMinutes)) : 5));
  const baseCloseMinutes = 21 * 60; // 21:00
  const triggerStartTime = formatSimulatedClock(baseCloseMinutes - simTrigger);
  const sampleBidOffset = Math.max(1, Math.min(simTrigger, Math.ceil(simTrigger / 2)));
  const sampleBidTime = formatSimulatedClock(baseCloseMinutes - sampleBidOffset);
  const newCloseTime = formatSimulatedClock(baseCloseMinutes + simExtend);

  const savedAutoExtend = overview.settings?.autoExtend || {};
  const savedTriggerMinutes = Number(savedAutoExtend.triggerMinutes ?? triggerMinutes ?? 5);
  const savedExtendMinutes = Number(savedAutoExtend.extendMinutes ?? extendMinutes ?? 5);

  return (
    <div className="space-y-6">
      {/* SECTION: OVERVIEW */}
      {section === 'overview' && (
        overviewLoading ? (
          <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-slate-200 bg-white">
            <Spinner label="Đang tải thống kê trung tâm quản trị..." />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Page Heading */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-xl font-bold text-[#12161F]">
                  Tổng quan vận hành sàn
                </h1>
                <p className="mt-0.5 text-sm text-[#64748B]">
                  Theo dõi phiên đấu giá gần đây, hàng chờ nâng cấp Người bán và chỉ số toàn hệ
                  thống.
                </p>
              </div>
              <button
                type="button"
                onClick={loadOverview}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-[#12161F] transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                <span>Làm mới dữ liệu</span>
              </button>
            </div>

            {/* 4-column Unified KPI Strip */}
            <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-5">
                <p className="text-xs font-medium text-[#64748B]">Tổng sản phẩm</p>
                <p className="mt-1.5 text-2xl font-bold text-[#12161F] tabular-nums">
                  {overview.stats.totalProducts ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                  {overview.stats.activeProducts ?? 0} đang mở, {overview.stats.endedProducts ?? 0}{' '}
                  đã chốt
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-[#64748B]">Danh mục 2 cấp</p>
                <p className="mt-1.5 text-2xl font-bold text-[#12161F] tabular-nums">
                  {overview.stats.totalCategories ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                  {parentCategories.length} danh mục cấp 1
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-[#64748B]">Người dùng</p>
                <p className="mt-1.5 text-2xl font-bold text-[#12161F] tabular-nums">
                  {overview.stats.totalUsers ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                  {overview.userCounts.seller ?? 0} người bán, {overview.userCounts.banned ?? 0} bị
                  khóa
                </p>
              </div>

              <div className="p-5">
                <p className="text-xs font-medium text-[#64748B]">Chờ duyệt Seller</p>
                <p
                  className={`mt-1.5 text-2xl font-bold tabular-nums ${
                    (overview.stats.pendingUpgrades ?? 0) > 0
                      ? 'text-[#B45309]'
                      : 'text-[#12161F]'
                  }`}
                >
                  {overview.stats.pendingUpgrades ?? 0}
                </p>
                <Link
                  to="/admin/upgrades"
                  className="mt-1 inline-block text-xs font-medium text-[#1D4ED8] hover:underline"
                >
                  Xem hàng chờ duyệt
                </Link>
              </div>
            </div>

            {/* 2-Column Operational Dashboard Grid */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Left: Recent Auctions Table */}
              <section className="overflow-hidden rounded-lg border border-slate-200 bg-white xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#12161F]">
                      Phiên đấu giá gần đây
                    </h2>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      Các sản phẩm mới niêm yết hoặc đang có hoạt động gần nhất trên sàn.
                    </p>
                  </div>
                  <Link
                    to="/admin/products"
                    className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#1D4ED8] transition-colors hover:border-slate-300 hover:bg-slate-50"
                  >
                    Quản lý tất cả
                  </Link>
                </div>

                {overview.recentProducts.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#64748B]">
                    Chưa có phiên đấu giá nào trên hệ thống.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#475569]">
                          <th className="px-4 py-3">Sản phẩm</th>
                          <th className="px-4 py-3">Người bán</th>
                          <th className="px-4 py-3 text-right">Giá hiện tại</th>
                          <th className="px-4 py-3 text-right">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.recentProducts.map((product) => {
                          const statusKey = String(product.status || 'active').toLowerCase();
                          const meta = PRODUCT_STATUS_LABELS[statusKey] || {
                            label: statusKey,
                            cls: 'border-slate-200 bg-slate-100 text-[#475569]',
                          };
                          const imgSrc = resolveImageUrl(product.thumbnail || product.images?.[0]);
                          return (
                            <tr key={product.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={imgSrc}
                                    alt={product.title}
                                    className="h-10 w-12 shrink-0 rounded border border-slate-200 object-cover"
                                    loading="lazy"
                                  />
                                  <div className="min-w-0 max-w-[260px]">
                                    <Link
                                      to={`/products/${product.id}`}
                                      className="line-clamp-1 font-medium text-[#12161F] hover:text-[#1D4ED8]"
                                    >
                                      {product.title}
                                    </Link>
                                    <div className="mt-0.5 flex items-center gap-3 text-xs text-[#64748B] tabular-nums">
                                      <span>#{product.id}</span>
                                      <span>{Number(product.bidCount || 0)} lượt giá</span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs text-[#475569]">
                                {product.seller?.name || '—'}
                              </td>
                              <td className="px-4 py-3 text-right text-sm font-semibold text-[#12161F] tabular-nums">
                                {formatCurrency(product.currentPrice)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <span
                                  className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${meta.cls}`}
                                >
                                  {meta.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Right: Pending Seller Upgrades + Current Auto-Extend Summary */}
              <div className="space-y-5 xl:col-span-5">
                {/* Pending Upgrades Queue Preview */}
                <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#12161F]">
                        Hàng chờ duyệt Seller
                      </h2>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Đề nghị nâng cấp tài khoản Người bán đang chờ phê duyệt.
                      </p>
                    </div>
                    <Link
                      to="/admin/upgrades"
                      className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#1D4ED8] transition-colors hover:border-slate-300 hover:bg-slate-50"
                    >
                      Mở trang duyệt
                    </Link>
                  </div>

                  {pendingUpgradePreview.length === 0 ? (
                    <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-[#15803D]">
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <p className="mt-3 text-sm font-medium text-[#12161F]">
                        Không có yêu cầu chờ duyệt
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Mọi yêu cầu nâng cấp Người bán hiện đã được xử lý xong.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {pendingUpgradePreview.map((req) => {
                        const rating = formatRating(req.user?.ratingPlus, req.user?.ratingMinus);
                        return (
                          <li
                            key={req.id}
                            className="flex flex-wrap items-start justify-between gap-2 px-5 py-3.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#12161F]">
                                {req.user?.name || `Người dùng #${req.userId}`}
                              </p>
                              <p className="truncate text-xs text-[#64748B]">
                                {req.user?.email || 'Chưa có email'}
                              </p>
                              <p className="mt-1 text-xs text-[#475569] tabular-nums">
                                Uy tín: {rating.label}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-[#B45309]">
                                Chờ duyệt
                              </span>
                              <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                                {formatDate(req.requestDate)}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Auto-Extend Config Summary Card */}
                <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                    <div className="flex items-center gap-2">
                      <Timer className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-[#12161F]">
                        Cấu hình Tự động gia hạn hiện tại
                      </h2>
                    </div>
                    <Link
                      to="/admin/settings"
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Chỉnh sửa cấu hình
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 divide-x divide-slate-200 bg-[#F8FAFC]">
                    <div className="px-5 py-4">
                      <p className="text-xs font-medium text-[#64748B]">Ngưỡng kích hoạt</p>
                      <p className="mt-1 text-xl font-bold text-[#12161F] tabular-nums">
                        {savedTriggerMinutes} phút cuối
                      </p>
                    </div>
                    <div className="px-5 py-4">
                      <p className="text-xs font-medium text-[#64748B]">Gia hạn cộng thêm</p>
                      <p className="mt-1 text-xl font-bold text-[#1D4ED8] tabular-nums">
                        +{savedExtendMinutes} phút
                      </p>
                    </div>
                  </div>
                  <p className="border-t border-slate-200 px-5 py-3 text-xs leading-relaxed text-[#475569]">
                    Khi có lượt đặt giá mới trong vòng{' '}
                    <span className="font-semibold text-[#12161F] tabular-nums">
                      {savedTriggerMinutes} phút
                    </span>{' '}
                    cuối, phiên bật tự gia hạn sẽ cộng thêm{' '}
                    <span className="font-semibold text-[#12161F] tabular-nums">
                      {savedExtendMinutes} phút
                    </span>
                    .
                  </p>
                </section>
              </div>
            </div>
          </div>
        )
      )}

      {/* SECTION: CATEGORIES (2 levels) */}
      {section === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-6 py-4">
            <div>
              <h1 className="font-display text-lg font-bold text-[#12161F]">Cây danh mục 2 cấp</h1>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Không thể xóa danh mục đang có sản phẩm hoặc vẫn còn danh mục con bên trong.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateCategory('')}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#12161F] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm danh mục</span>
            </button>
          </div>

          {catLoading ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-lg border border-slate-200 bg-white">
              <Spinner label="Đang tải danh mục..." />
            </div>
          ) : categoriesList.length === 0 ? (
            <EmptyState
              icon={FolderTree}
              title="Chưa có danh mục nào"
              description="Tạo danh mục cấp 1 đầu tiên để phân loại sản phẩm trên sàn."
            />
          ) : (
            <div className="space-y-3">
              {categoriesList.map((parent) => {
                const hasChildren = Array.isArray(parent.children) && parent.children.length > 0;
                const parentBlocked = Number(parent.productCount || 0) > 0 || hasChildren;
                const parentDisabledReason = hasChildren
                  ? 'Cần xóa hết danh mục con trước khi xóa danh mục cha'
                  : Number(parent.productCount || 0) > 0
                    ? `Đang có ${parent.productCount} sản phẩm thuộc danh mục này`
                    : '';

                return (
                  <div
                    key={parent.id}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] px-5 py-3.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-sm font-bold text-[#12161F]">{parent.name}</span>
                          <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-[#475569] tabular-nums">
                            {parent.totalProductCount ?? parent.productCount ?? 0} sản phẩm
                          </span>
                          <span className="text-xs text-[#64748B] tabular-nums">
                            {parent.children?.length || 0} danh mục con
                          </span>
                        </div>
                        {parent.description && (
                          <p className="mt-0.5 text-xs text-[#64748B]">{parent.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openCreateCategory(parent.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#1D4ED8] hover:bg-blue-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Thêm con</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCategory(parent)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#12161F] hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          disabled={parentBlocked}
                          title={parentDisabledReason || 'Xóa danh mục'}
                          onClick={() => setDeleteCatTarget(parent)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-[#B91C1C] hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>

                    {hasChildren && (
                      <ul className="divide-y divide-slate-100 border-t border-slate-200">
                        {parent.children.map((child) => {
                          const childBlocked = Number(child.productCount || 0) > 0;
                          return (
                            <li
                              key={child.id}
                              className="flex flex-wrap items-center justify-between gap-3 py-3 pl-9 pr-5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium text-[#12161F]">
                                    {child.name}
                                  </span>
                                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-[#475569] tabular-nums">
                                    {child.productCount || 0} sản phẩm
                                  </span>
                                </div>
                                {child.description && (
                                  <p className="mt-0.5 text-xs text-[#64748B]">
                                    {child.description}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditCategory(child)}
                                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#12161F] hover:bg-slate-50"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                  <span>Sửa</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={childBlocked}
                                  title={
                                    childBlocked
                                      ? `Đang có ${child.productCount} sản phẩm thuộc danh mục này`
                                      : 'Xóa danh mục con'
                                  }
                                  onClick={() => setDeleteCatTarget(child)}
                                  className="inline-flex h-7 items-center gap-1 rounded border border-red-200 bg-white px-2.5 text-xs font-medium text-[#B91C1C] hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:hover:bg-white"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  <span>Xóa</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION: PRODUCTS */}
      {section === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-lg font-bold text-[#12161F]">
                Kiểm duyệt sản phẩm
              </h1>
              <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                Tổng cộng {prodData.total} sản phẩm khớp bộ lọc hiện tại.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setProdPage(1);
                setProdQuery(prodSearchInput.trim());
              }}
              className="relative flex flex-1 items-center"
            >
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={prodSearchInput}
                onChange={(e) => setProdSearchInput(e.target.value)}
                placeholder="Tìm theo tên sản phẩm..."
                className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-16 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-1 inline-flex h-7 items-center rounded bg-[#12161F] px-2.5 text-xs font-medium text-white hover:bg-[#1E293B]"
              >
                Tìm
              </button>
            </form>

            <div className="flex items-center gap-2">
              <label htmlFor="admin-prod-status" className="text-xs font-medium text-[#64748B]">
                Trạng thái:
              </label>
              <select
                id="admin-prod-status"
                value={prodStatus}
                onChange={(e) => {
                  setProdStatus(e.target.value);
                  setProdPage(1);
                }}
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">Tất cả</option>
                <option value="active">Đang hoạt động</option>
                <option value="ended">Đã kết thúc</option>
                <option value="removed">Đã gỡ bỏ</option>
                <option value="draft">Bản nháp</option>
              </select>
            </div>
          </div>

          {prodLoading ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-lg border border-slate-200 bg-white">
              <Spinner label="Đang tải danh sách sản phẩm..." />
            </div>
          ) : prodData.products.length === 0 ? (
            <EmptyState
              icon={Package}
              title="Không tìm thấy sản phẩm phù hợp"
              description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái."
            />
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#475569]">
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Người bán</th>
                      <th className="px-4 py-3 text-right">Giá hiện tại</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {prodData.products.map((product) => {
                      const statusKey = String(product.status || 'active').toLowerCase();
                      const meta = PRODUCT_STATUS_LABELS[statusKey] || {
                        label: statusKey,
                        cls: 'border-slate-200 bg-slate-100 text-[#475569]',
                      };
                      const imgSrc = resolveImageUrl(product.thumbnail || product.images?.[0]);
                      return (
                        <tr key={product.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={imgSrc}
                                alt={product.title}
                                className="h-11 w-14 shrink-0 rounded border border-slate-200 object-cover"
                                loading="lazy"
                              />
                              <div className="min-w-0 max-w-sm">
                                <Link
                                  to={`/products/${product.id}`}
                                  className="line-clamp-1 font-medium text-[#12161F] hover:text-[#1D4ED8]"
                                >
                                  {product.title}
                                </Link>
                                <div className="mt-0.5 flex items-center gap-3 text-xs text-[#64748B] tabular-nums">
                                  <span>#{product.id}</span>
                                  <span>{Number(product.bidCount || 0)} lượt giá</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#475569]">
                            {product.seller?.name || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-[#12161F] tabular-nums">
                            {formatCurrency(product.currentPrice)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${meta.cls}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Link
                                to={`/products/${product.id}`}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#475569] hover:bg-slate-50 hover:text-[#12161F]"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Xem</span>
                              </Link>
                              {statusKey === 'removed' ? (
                                <button
                                  type="button"
                                  disabled={prodActionBusy}
                                  onClick={() => handleRestoreProduct(product.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 text-xs font-medium text-[#15803D] hover:bg-emerald-50 disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Khôi phục</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={prodActionBusy}
                                  onClick={() => setRemoveProdTarget(product)}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 text-xs font-medium text-[#B91C1C] hover:bg-red-50 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Gỡ bỏ</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                page={prodPage}
                totalPages={prodData.totalPages}
                onPageChange={(next) => setProdPage(next)}
                className="pt-2"
              />
            </>
          )}
        </div>
      )}

      {/* SECTION: USERS */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-lg font-bold text-[#12161F]">Quản lý người dùng</h1>
              <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
                Hiển thị {usersList.length} tài khoản thành viên.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setUserQuery(userSearchInput.trim());
              }}
              className="relative flex flex-1 items-center"
            >
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={userSearchInput}
                onChange={(e) => setUserSearchInput(e.target.value)}
                placeholder="Tìm theo tên hoặc email thành viên..."
                className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-16 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="submit"
                className="absolute right-1 inline-flex h-7 items-center rounded bg-[#12161F] px-2.5 text-xs font-medium text-white hover:bg-[#1E293B]"
              >
                Tìm
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Lọc vai trò"
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">Mọi vai trò</option>
                <option value="bidder">Người đấu giá</option>
                <option value="seller">Người bán</option>
                <option value="admin">Quản trị</option>
              </select>

              <select
                aria-label="Lọc trạng thái tài khoản"
                value={userStatus}
                onChange={(e) => setUserStatus(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">Mọi trạng thái</option>
                <option value="active">Hoạt động</option>
                <option value="banned">Đã khóa</option>
              </select>
            </div>
          </div>

          {usersLoading ? (
            <div className="flex min-h-[260px] items-center justify-center rounded-lg border border-slate-200 bg-white">
              <Spinner label="Đang tải danh sách người dùng..." />
            </div>
          ) : usersList.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Không tìm thấy người dùng nào"
              description="Thử xóa bộ lọc hoặc nhập từ khóa tìm kiếm khác."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#475569]">
                    <th className="px-4 py-3">Thành viên</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Uy tín</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((u) => {
                    const roleKey = String(u.role || 'bidder').toLowerCase();
                    const roleMeta = ROLE_BADGES[roleKey] || ROLE_BADGES.bidder;
                    const isBanned = String(u.status || 'active').toLowerCase() === 'banned';
                    const isSelf = String(u.id) === String(user?.id);
                    const canToggleBan = !isSelf && roleKey !== 'admin';
                    const rating = formatRating(u.ratingPlus, u.ratingMinus);

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#12161F]">{u.name}</p>
                          <p className="text-xs text-[#64748B]">{u.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${roleMeta.cls}`}
                          >
                            {roleMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                              isBanned
                                ? 'border-red-200 bg-red-50 text-[#B91C1C]'
                                : 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                            }`}
                          >
                            {isBanned ? 'Đã khóa' : 'Hoạt động'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#475569] tabular-nums">
                          {rating.label}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserProducts(u)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#12161F] hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                              <span>Xem sản phẩm</span>
                            </button>

                            {canToggleBan && (
                              <button
                                type="button"
                                onClick={() =>
                                  setUserConfirmAction({
                                    type: isBanned ? 'unban' : 'ban',
                                    user: u,
                                  })
                                }
                                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium ${
                                  isBanned
                                    ? 'border-emerald-200 bg-white text-[#15803D] hover:bg-emerald-50'
                                    : 'border-red-200 bg-white text-[#B91C1C] hover:bg-red-50'
                                }`}
                              >
                                {isBanned ? (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Mở khóa</span>
                                  </>
                                ) : (
                                  <>
                                    <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Khóa</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setUserConfirmAction({ type: 'reset', user: u })}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#475569] hover:bg-slate-50 hover:text-[#12161F]"
                            >
                              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Đặt lại mật khẩu</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: SELLER UPGRADE REQUESTS */}
      {section === 'upgrades' && (
        <div className="space-y-4">
          <div>
            <h1 className="font-display text-lg font-bold text-[#12161F]">
              Duyệt yêu cầu nâng cấp Seller
            </h1>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Xét duyệt hồ sơ Người đấu giá đề nghị mở quyền đăng bán trong 7 ngày trải nghiệm.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3.5">
            {[
              { id: 'pending', label: 'Chờ duyệt', count: upgradeData.counts.pending },
              { id: 'approved', label: 'Đã phê duyệt', count: upgradeData.counts.approved },
              { id: 'rejected', label: 'Đã từ chối', count: upgradeData.counts.rejected },
              { id: 'all', label: 'Tất cả', count: upgradeData.counts.total },
            ].map((pill) => {
              const active = upgradeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setUpgradeFilter(pill.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#12161F] bg-[#12161F] text-white'
                      : 'border-slate-200 bg-white text-[#475569] hover:border-slate-300 hover:text-[#12161F]'
                  }`}
                >
                  <span>{pill.label}</span>
                  {typeof pill.count === 'number' && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#475569]'
                      }`}
                    >
                      {pill.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {upgradeLoading ? (
            <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-slate-200 bg-white">
              <Spinner label="Đang tải yêu cầu nâng cấp..." />
            </div>
          ) : upgradeData.requests.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="Không có yêu cầu nâng cấp nào trong mục này"
              description="Các đề nghị nâng cấp tài khoản Người bán mới từ thành viên sẽ hiển thị tại đây."
            />
          ) : (
            <div className="space-y-3">
              {upgradeData.requests.map((req) => {
                const status = String(req.status || '').toLowerCase();
                const isPending = status === 'pending';
                const busy = upgradeBusyId === req.id;
                const rating = formatRating(req.user?.ratingPlus, req.user?.ratingMinus);

                return (
                  <div
                    key={req.id}
                    className="rounded-lg border border-slate-200 bg-white p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#12161F]">
                            {req.user?.name || `Người dùng #${req.userId}`}
                          </span>
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                              status === 'approved'
                                ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                                : status === 'rejected'
                                  ? 'border-red-200 bg-red-50 text-[#B91C1C]'
                                  : 'border-amber-200 bg-amber-50 text-[#B45309]'
                            }`}
                          >
                            {status === 'approved'
                              ? 'Đã phê duyệt'
                              : status === 'rejected'
                                ? 'Đã từ chối'
                                : 'Đang chờ duyệt'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#64748B]">
                          <span>{req.user?.email}</span>
                          <span className="tabular-nums">Uy tín: {rating.label}</span>
                        </div>
                      </div>
                      <span className="text-xs text-[#64748B] tabular-nums">
                        Gửi lúc {formatDate(req.requestDate)}
                      </span>
                    </div>

                    {!isPending && req.adminNote && (
                      <p className="mt-3 rounded-md border border-slate-100 bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                        Ghi chú quản trị: {req.adminNote}
                      </p>
                    )}

                    {isPending && (
                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={upgradeNotes[req.id] || ''}
                          onChange={(e) =>
                            setUpgradeNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Ghi chú duyệt / lý do từ chối (tùy chọn)..."
                          className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpgradeDecision(req.id, 'approve')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#15803D] px-3.5 text-xs font-medium text-white hover:bg-[#166534] disabled:opacity-60"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Phê duyệt</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpgradeDecision(req.id, 'reject')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 text-xs font-medium text-[#B91C1C] hover:bg-red-50 disabled:opacity-60"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION: SYSTEM SETTINGS */}
      {section === 'settings' && (
        overviewLoading ? (
          <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-slate-200 bg-white">
            <Spinner label="Đang tải cấu hình hệ thống..." />
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-xl font-bold text-[#12161F]">
                Cấu hình vận hành toàn sàn
              </h1>
              <p className="mt-0.5 text-sm text-[#64748B]">
                Điều chỉnh tham số tự động gia hạn chống đặt giá phút chót áp dụng chung cho hệ
                thống.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Auto-Extend Form */}
              <div className="rounded-lg border border-slate-200 bg-white lg:col-span-7">
                <div className="flex items-start gap-3 border-b border-slate-200 px-6 py-4">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-[#F8FAFC] text-[#1D4ED8]">
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-bold text-[#12161F]">
                      Tham số Tự động gia hạn (Auto-Extend)
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">
                      Áp dụng ngay cho tất cả phiên đấu giá có bật chế độ tự động gia hạn khi nhận
                      lượt trả giá hợp lệ mới.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveSettings} className="space-y-5 p-6">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="cfg-trigger"
                        className="block text-sm font-medium text-[#12161F]"
                      >
                        Ngưỡng kích hoạt (phút cuối)
                      </label>
                      <input
                        id="cfg-trigger"
                        type="number"
                        min={1}
                        max={120}
                        required
                        value={triggerMinutes}
                        onChange={(e) => setTriggerMinutes(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <p className="mt-1.5 text-xs text-[#64748B]">
                        Số nguyên từ 1 đến 120 phút trước thời điểm kết thúc.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="cfg-extend"
                        className="block text-sm font-medium text-[#12161F]"
                      >
                        Thời gian gia hạn thêm (phút)
                      </label>
                      <input
                        id="cfg-extend"
                        type="number"
                        min={1}
                        max={120}
                        required
                        value={extendMinutes}
                        onChange={(e) => setExtendMinutes(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <p className="mt-1.5 text-xs text-[#64748B]">
                        Số phút cộng thêm vào hạn chót (1 đến 120 phút).
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-xs text-[#64748B] tabular-nums">
                      Đang áp dụng: {savedTriggerMinutes} phút cuối / +{savedExtendMinutes} phút
                    </span>
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="inline-flex h-10 items-center gap-2 rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                    >
                      {savingSettings && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      <span>{savingSettings ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Live Example Side Panel */}
              <aside className="rounded-lg border border-slate-200 bg-white lg:col-span-5">
                <div className="border-b border-slate-200 px-5 py-4">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <h2 className="font-display text-base font-bold text-[#12161F]">
                      Minh họa cơ chế chống đặt giá phút chót
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    Mô phỏng trực tiếp với cấu hình {simTrigger} phút cuối / +{simExtend} phút.
                  </p>
                </div>

                <div className="p-5">
                  <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-slate-400 bg-white"
                      />
                      <p className="text-xs font-semibold text-[#64748B] tabular-nums">
                        Hạn chót ban đầu: 21:00
                      </p>
                      <p className="mt-0.5 text-sm text-[#12161F]">
                        Phiên đấu giá bật tự động gia hạn đang mở bình thường.
                      </p>
                    </li>

                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[#B45309] bg-amber-50"
                      />
                      <p className="text-xs font-semibold text-[#B45309] tabular-nums">
                        {triggerStartTime} — Bắt đầu vùng kích hoạt ({simTrigger} phút cuối)
                      </p>
                      <p className="mt-0.5 text-sm text-[#475569]">
                        Mọi lượt trả giá hợp lệ kể từ mốc này sẽ kích hoạt cộng giờ tự động.
                      </p>
                    </li>

                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[#1D4ED8] bg-blue-50"
                      />
                      <p className="text-xs font-semibold text-[#1D4ED8] tabular-nums">
                        {sampleBidTime} — Có người trả giá mới
                      </p>
                      <p className="mt-0.5 text-sm text-[#475569]">
                        Lượt trả giá rơi vào {simTrigger} phút cuối trước hạn chót 21:00.
                      </p>
                    </li>

                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[#15803D] bg-emerald-50"
                      />
                      <p className="text-xs font-semibold text-[#15803D] tabular-nums">
                        Hạn chót mới: {newCloseTime} (+{simExtend} phút)
                      </p>
                      <p className="mt-0.5 text-sm text-[#12161F]">
                        Các thành viên khác có thêm thời gian công bằng để phản hồi giá mới.
                      </p>
                    </li>
                  </ol>
                </div>
              </aside>
            </div>
          </div>
        )
      )}

      {/* Modal: Create / Edit Category */}
      <Modal
        open={catModalOpen}
        onClose={() => !catSubmitting && setCatModalOpen(false)}
        title={editingCat ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          {catError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/70 px-3 py-2.5 text-sm text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{catError}</span>
            </div>
          )}

          <div>
            <label htmlFor="cat-name" className="block text-sm font-medium text-[#12161F]">
              Tên danh mục <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={catForm.name}
              onChange={(e) => setCatForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Ví dụ: Đồng hồ cơ cổ điển"
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="cat-parent" className="block text-sm font-medium text-[#12161F]">
              Danh mục cha (để trống nếu là cấp 1)
            </label>
            <select
              id="cat-parent"
              value={catForm.parentId}
              disabled={Boolean(editingCat?.children?.length > 0)}
              onChange={(e) => setCatForm((prev) => ({ ...prev, parentId: e.target.value }))}
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] disabled:bg-slate-100"
            >
              <option value="">Không có (Danh mục cấp 1)</option>
              {parentCategories
                .filter((p) => !editingCat || String(p.id) !== String(editingCat.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
            {editingCat?.children?.length > 0 && (
              <p className="mt-1 text-xs text-[#64748B]">
                Danh mục đang chứa danh mục con không thể chuyển thành cấp 2.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="cat-desc" className="block text-sm font-medium text-[#12161F]">
              Mô tả (tùy chọn)
            </label>
            <textarea
              id="cat-desc"
              rows={3}
              value={catForm.description}
              onChange={(e) => setCatForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Mô tả ngắn gọn về nhóm sản phẩm này..."
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              disabled={catSubmitting}
              className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={catSubmitting}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B] disabled:opacity-60"
            >
              {catSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{editingCat ? 'Lưu thay đổi' : 'Thêm danh mục'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: View User Products */}
      <Modal
        open={Boolean(userProductsModal)}
        onClose={() => setUserProductsModal(null)}
        title={`Hoạt động sản phẩm: ${userProductsModal?.user?.name || ''}`}
        subtitle={userProductsModal?.user?.email}
        maxWidth="max-w-2xl"
      >
        {userProductsModal?.loading ? (
          <div className="flex min-h-[180px] items-center justify-center">
            <Spinner label="Đang tải danh sách sản phẩm..." />
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[#12161F]">
                Sản phẩm đã đăng bán ({userProductsModal?.sellerProducts?.length || 0})
              </h3>
              {!userProductsModal?.sellerProducts?.length ? (
                <p className="mt-1.5 text-xs text-[#64748B]">Chưa đăng bán sản phẩm nào.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200">
                  {userProductsModal.sellerProducts.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <Link
                        to={`/products/${p.id}`}
                        className="truncate font-medium text-[#1D4ED8] hover:underline"
                      >
                        {p.title}
                      </Link>
                      <span className="shrink-0 font-semibold text-[#12161F] tabular-nums">
                        {formatCurrency(p.currentPrice)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#12161F]">
                Sản phẩm đã tham gia đấu giá ({userProductsModal?.biddingProducts?.length || 0})
              </h3>
              {!userProductsModal?.biddingProducts?.length ? (
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Chưa tham gia đấu giá sản phẩm nào.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200">
                  {userProductsModal.biddingProducts.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <Link
                        to={`/products/${p.id}`}
                        className="truncate font-medium text-[#1D4ED8] hover:underline"
                      >
                        {p.title}
                      </Link>
                      <span className="shrink-0 font-semibold text-[#12161F] tabular-nums">
                        {formatCurrency(p.currentPrice)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ConfirmModal: Delete Category */}
      <ConfirmModal
        open={Boolean(deleteCatTarget)}
        onClose={() => setDeleteCatTarget(null)}
        onConfirm={handleConfirmDeleteCategory}
        title="Xóa danh mục?"
        description={
          deleteCatTarget
            ? `Bạn có chắc muốn xóa vĩnh viễn danh mục "${deleteCatTarget.name}"?`
            : ''
        }
        confirmLabel="Xóa danh mục"
        tone="danger"
        loading={deleteCatBusy}
      />

      {/* ConfirmModal: Remove Product */}
      <ConfirmModal
        open={Boolean(removeProdTarget)}
        onClose={() => setRemoveProdTarget(null)}
        onConfirm={handleConfirmRemoveProduct}
        title="Gỡ bỏ sản phẩm khỏi sàn?"
        description={
          removeProdTarget
            ? `Sản phẩm "${removeProdTarget.title}" sẽ bị ẩn khỏi toàn bộ người dùng. Bạn có thể khôi phục lại bất cứ lúc nào.`
            : ''
        }
        confirmLabel="Gỡ bỏ"
        tone="danger"
        loading={prodActionBusy}
      />

      {/* ConfirmModal: User Ban / Unban / Reset Password */}
      <ConfirmModal
        open={Boolean(userConfirmAction)}
        onClose={() => setUserConfirmAction(null)}
        onConfirm={handleConfirmUserAction}
        title={
          userConfirmAction?.type === 'ban'
            ? 'Khóa tài khoản người dùng?'
            : userConfirmAction?.type === 'unban'
              ? 'Mở khóa tài khoản người dùng?'
              : 'Đặt lại mật khẩu ngẫu nhiên?'
        }
        description={
          userConfirmAction?.type === 'ban'
            ? `Tài khoản ${userConfirmAction.user.name} (${userConfirmAction.user.email}) sẽ không thể đăng nhập hoặc tham gia đấu giá cho đến khi được mở khóa.`
            : userConfirmAction?.type === 'unban'
              ? `Khôi phục quyền truy cập cho tài khoản ${userConfirmAction.user.name}.`
              : userConfirmAction
                ? `Hệ thống sẽ tạo mật khẩu mới ngẫu nhiên cho ${userConfirmAction.user.name} và gửi thông báo qua email ${userConfirmAction.user.email}.`
                : ''
        }
        confirmLabel={
          userConfirmAction?.type === 'ban'
            ? 'Khóa tài khoản'
            : userConfirmAction?.type === 'unban'
              ? 'Mở khóa'
              : 'Đặt lại mật khẩu'
        }
        tone={userConfirmAction?.type === 'ban' ? 'danger' : 'primary'}
        loading={userActionBusy}
      />
    </div>
  );
}
