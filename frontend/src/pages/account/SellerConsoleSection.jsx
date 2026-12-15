import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  AlertCircle,
  Check,
  Clock,
  FilePlus2,
  ImagePlus,
  Loader2,
  Lock,
  PackageCheck,
  Pencil,
  Plus,
  ShieldAlert,
  Store,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  formatCurrency,
  formatDate,
  formatRating,
  ORDER_STATUS_META,
  resolveImageUrl,
} from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CountdownTimer } from '../../components/CountdownTimer';
import { Modal } from '../../components/Modal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { QuillEditor } from '../../components/QuillEditor';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

function defaultEndDateLocal() {
  return dayjs().add(3, 'day').format('YYYY-MM-DDTHH:mm');
}

function toDatetimeLocal(value) {
  if (!value) return '';
  const d = dayjs(value);
  return d.isValid() ? d.format('YYYY-MM-DDTHH:mm') : '';
}

function stripHtmlTags(html = '') {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseExternalUrls(text = '') {
  return String(text || '')
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => /^https?:\/\//i.test(line));
}

function formatPricePreview(raw) {
  const numeric = Number(String(raw || '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return '';
  return formatCurrency(numeric);
}

export default function SellerConsoleSection() {
  const { user, categories: globalCategories } = useAuth();
  const toast = useToast();

  const isAuthorized = useMemo(() => {
    if (!user) return false;
    const role = String(user.role || '').toLowerCase();
    const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r).toLowerCase()) : [];
    return role === 'seller' || role === 'admin' || roles.includes('seller') || roles.includes('admin');
  }, [user]);

  const [activeTab, setActiveTab] = useState('selling');
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState({
    sellingProducts: [],
    soldProducts: [],
    draftProducts: [],
    bidRequests: [],
    autoExtendSettings: { triggerMinutes: 5, extendMinutes: 5 },
    categories: [],
    stats: { sellingCount: 0, soldCount: 0, pendingBidRequestsCount: 0 },
  });

  // Append description modal state
  const [appendTarget, setAppendTarget] = useState(null);
  const [appendContent, setAppendContent] = useState('');
  const [appendSubmitting, setAppendSubmitting] = useState(false);

  // Edit product modal state
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: '',
    categoryId: '',
    shortDescription: '',
    startPrice: '',
    stepPrice: '',
    buyNowPrice: '',
    endDate: '',
    autoExtend: true,
  });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete confirm modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  // Create product form state
  const fileInputRef = useRef(null);
  const [createForm, setCreateForm] = useState({
    title: '',
    categoryId: '',
    shortDescription: '',
    fullDescription: '',
    startPrice: '',
    stepPrice: '',
    buyNowPrice: '',
    endDate: defaultEndDateLocal(),
    autoExtend: true,
    imageUrlsText: '',
  });
  const [selectedFiles, setSelectedFiles] = useState([]); // [{ file, previewUrl, id }]
  const [dragActive, setDragActive] = useState(false);
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createError, setCreateError] = useState('');

  // Bid request notes & loading
  const [requestNotes, setRequestNotes] = useState({});
  const [processingRequestId, setProcessingRequestId] = useState(null);

  const loadDashboard = useCallback(async () => {
    if (!isAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get('/api/seller/dashboard');
      setDashboard({
        sellingProducts: Array.isArray(res.sellingProducts) ? res.sellingProducts : [],
        soldProducts: Array.isArray(res.soldProducts) ? res.soldProducts : [],
        draftProducts: Array.isArray(res.draftProducts) ? res.draftProducts : [],
        bidRequests: Array.isArray(res.bidRequests) ? res.bidRequests : [],
        autoExtendSettings: res.autoExtendSettings || { triggerMinutes: 5, extendMinutes: 5 },
        categories: Array.isArray(res.categories) ? res.categories : [],
        stats: res.stats || { sellingCount: 0, soldCount: 0, pendingBidRequestsCount: 0 },
      });
    } catch (err) {
      toast.error(err?.message || 'Không thể tải dữ liệu kênh người bán.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorized, toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      selectedFiles.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoryTree = dashboard.categories.length > 0 ? dashboard.categories : globalCategories;

  // Helpers for create product file handling
  const addImageFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => f.type?.startsWith('image/'));
    if (incoming.length === 0) return;

    setSelectedFiles((prev) => {
      const remainingSlots = Math.max(0, 10 - prev.length);
      const accepted = incoming.slice(0, remainingSlots).map((file) => ({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      if (incoming.length > remainingSlots) {
        toast.info('Chỉ hỗ trợ tối đa 10 tệp ảnh tải lên cho mỗi sản phẩm.');
      }
      return [...prev, ...accepted];
    });
  };

  const removeSelectedFile = (id) => {
    setSelectedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const externalUrls = useMemo(
    () => parseExternalUrls(createForm.imageUrlsText),
    [createForm.imageUrlsText]
  );
  const totalImagesCount = selectedFiles.length + externalUrls.length;
  const plainFullDescLength = useMemo(
    () => stripHtmlTags(createForm.fullDescription).length,
    [createForm.fullDescription]
  );

  // Open append modal
  const openAppendModal = (product) => {
    setAppendTarget(product);
    setAppendContent('');
  };

  const handleAppendSubmit = async () => {
    if (!appendTarget) return;
    const plain = stripHtmlTags(appendContent);
    if (plain.length < 10) {
      toast.error('Nội dung bổ sung mô tả cần tối thiểu 10 ký tự.');
      return;
    }

    setAppendSubmitting(true);
    try {
      await api.post(`/api/seller/products/${appendTarget.id}/descriptions`, {
        content: appendContent,
      });
      toast.success('Đã bổ sung mô tả sản phẩm và thông báo tới người theo dõi.');
      setAppendTarget(null);
      setAppendContent('');
      await loadDashboard();
    } catch (err) {
      toast.error(err?.message || 'Không thể bổ sung mô tả.');
    } finally {
      setAppendSubmitting(false);
    }
  };

  // Open edit modal
  const openEditModal = (product) => {
    setEditTarget(product);
    setEditError('');
    setEditForm({
      title: product.title || '',
      categoryId: product.categoryId ? String(product.categoryId) : '',
      shortDescription: product.summary || '',
      startPrice: product.startPrice != null ? String(Math.round(Number(product.startPrice))) : '',
      stepPrice: product.bidStep != null ? String(Math.round(Number(product.bidStep))) : '',
      buyNowPrice:
        product.buyNowPrice != null ? String(Math.round(Number(product.buyNowPrice))) : '',
      endDate: toDatetimeLocal(product.endDate),
      autoExtend: Boolean(product.autoExtend),
    });
  };

  const handleEditSubmit = async (event) => {
    event.preventDefault();
    if (!editTarget) return;
    setEditError('');

    const hasBids = Number(editTarget.bidCount || 0) > 0;
    const payload = {
      title: editForm.title.trim(),
      categoryId: Number(editForm.categoryId),
      shortDescription: editForm.shortDescription.trim(),
      autoExtend: Boolean(editForm.autoExtend),
    };

    if (!hasBids) {
      payload.startPrice = editForm.startPrice;
      payload.stepPrice = editForm.stepPrice;
      payload.buyNowPrice = editForm.buyNowPrice.trim() ? editForm.buyNowPrice : null;
      if (editForm.endDate) {
        payload.endDate = new Date(editForm.endDate).toISOString();
      }
    }

    setEditSubmitting(true);
    try {
      await api.patch(`/api/seller/products/${editTarget.id}`, payload);
      toast.success('Đã cập nhật thông tin sản phẩm.');
      setEditTarget(null);
      await loadDashboard();
    } catch (err) {
      setEditError(err?.message || 'Không thể cập nhật sản phẩm.');
    } finally {
      setEditSubmitting(false);
    }
  };

  // Delete product
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSubmitting(true);
    try {
      await api.delete(`/api/seller/products/${deleteTarget.id}`);
      toast.success('Đã gỡ sản phẩm khỏi hệ thống.');
      setDeleteTarget(null);
      await loadDashboard();
    } catch (err) {
      toast.error(err?.message || 'Không thể gỡ sản phẩm.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  // Create product submit
  const handleCreateSubmit = async (event) => {
    event.preventDefault();
    setCreateError('');

    const title = createForm.title.trim();
    if (title.length < 8 || title.length > 120) {
      setCreateError('Tên sản phẩm phải từ 8 đến 120 ký tự.');
      return;
    }
    if (!createForm.categoryId) {
      setCreateError('Vui lòng chọn danh mục sản phẩm.');
      return;
    }
    if (plainFullDescLength < 50) {
      setCreateError('Mô tả chi tiết cần tối thiểu 50 ký tự văn bản thuần.');
      return;
    }
    if (!createForm.startPrice || !createForm.stepPrice) {
      setCreateError('Vui lòng nhập đầy đủ giá khởi điểm và bước giá.');
      return;
    }
    if (!createForm.endDate) {
      setCreateError('Vui lòng chọn thời gian kết thúc phiên đấu giá.');
      return;
    }
    if (totalImagesCount < 3) {
      setCreateError(`Vui lòng cung cấp tối thiểu 3 ảnh sản phẩm (hiện có ${totalImagesCount}).`);
      return;
    }

    const formData = new FormData();
    formData.append('title', title);
    formData.append('categoryId', String(createForm.categoryId));
    if (createForm.shortDescription.trim()) {
      formData.append('shortDescription', createForm.shortDescription.trim());
    }
    formData.append('fullDescription', createForm.fullDescription);
    formData.append('startPrice', String(createForm.startPrice).replace(/[^\d]/g, ''));
    formData.append('stepPrice', String(createForm.stepPrice).replace(/[^\d]/g, ''));
    if (createForm.buyNowPrice.trim()) {
      formData.append('buyNowPrice', String(createForm.buyNowPrice).replace(/[^\d]/g, ''));
    }
    formData.append('endDate', new Date(createForm.endDate).toISOString());
    formData.append('autoExtend', String(Boolean(createForm.autoExtend)));

    if (externalUrls.length > 0) {
      formData.append('imageUrls', externalUrls.join('\n'));
    }
    selectedFiles.forEach((entry) => {
      formData.append('productImages', entry.file);
    });

    setCreateSubmitting(true);
    try {
      await api.upload('/api/seller/products', formData, 'POST');
      toast.success('Đã đăng sản phẩm đấu giá mới.');

      selectedFiles.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      });
      setSelectedFiles([]);
      setCreateForm({
        title: '',
        categoryId: '',
        shortDescription: '',
        fullDescription: '',
        startPrice: '',
        stepPrice: '',
        buyNowPrice: '',
        endDate: defaultEndDateLocal(),
        autoExtend: true,
        imageUrlsText: '',
      });
      await loadDashboard();
      setActiveTab('selling');
    } catch (err) {
      setCreateError(err?.message || 'Không thể đăng sản phẩm. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  // Bid request approve / reject
  const handleBidRequestAction = async (reqId, action) => {
    setProcessingRequestId(reqId);
    try {
      const note = (requestNotes[reqId] || '').trim();
      const res = await api.patch(`/api/seller/bid-requests/${reqId}`, { action, note });
      toast.success(
        res?.message ||
          (action === 'approve'
            ? 'Đã chấp thuận yêu cầu tham gia đấu giá.'
            : 'Đã từ chối yêu cầu tham gia đấu giá.')
      );
      await loadDashboard();
    } catch (err) {
      toast.error(err?.message || 'Không thể xử lý yêu cầu.');
    } finally {
      setProcessingRequestId(null);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-[#B45309]">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-[#12161F]">
          Tài khoản chưa có quyền Người bán
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[#475569]">
          Bạn cần nâng cấp lên tài khoản Người bán để đăng sản phẩm đấu giá và quản lý giao dịch bán
          hàng.
        </p>
        <div className="mt-5">
          <Link
            to="/account/profile"
            className="inline-flex h-9 items-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
          >
            Xin nâng cấp tại Hồ sơ cá nhân
          </Link>
        </div>
      </div>
    );
  }

  const sellingList = [...dashboard.sellingProducts, ...dashboard.draftProducts];
  const pendingRequests = dashboard.bidRequests.filter(
    (r) => String(r.status || '').toLowerCase() === 'pending'
  );
  const processedRequests = dashboard.bidRequests.filter(
    (r) => String(r.status || '').toLowerCase() !== 'pending'
  );

  const tabs = [
    { id: 'selling', label: 'Đang đăng bán', count: sellingList.length },
    { id: 'sold', label: 'Đã bán / Hoàn tất', count: dashboard.soldProducts.length },
    { id: 'create', label: 'Đăng sản phẩm mới', icon: Plus },
    { id: 'requests', label: 'Duyệt người mua mới', count: pendingRequests.length },
  ];

  return (
    <div className="space-y-5">
      {/* Header + 3-Metric Ledger Strip + Sub-tabs */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
          <div>
            <h1 className="font-display text-xl font-bold text-[#12161F]">Kênh người bán</h1>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Đăng bán sản phẩm đấu giá, bổ sung thông tin phiên và xử lý đơn hàng sau khi chốt.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#12161F] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Đăng sản phẩm</span>
          </button>
        </div>

        {/* 3-metric architectural ledger bar */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 bg-[#F8F9FA]">
          <div className="px-5 py-3.5">
            <p className="text-xs font-medium text-[#64748B]">Đang đăng bán</p>
            <p className="mt-1 text-2xl font-bold text-[#12161F] tabular-nums">
              {dashboard.stats.sellingCount ?? dashboard.sellingProducts.length}
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-xs font-medium text-[#64748B]">Đã bán / Đã chốt</p>
            <p className="mt-1 text-2xl font-bold text-[#12161F] tabular-nums">
              {dashboard.stats.soldCount ?? dashboard.soldProducts.length}
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-xs font-medium text-[#64748B]">Yêu cầu duyệt mua mới</p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                pendingRequests.length > 0 ? 'text-[#B45309]' : 'text-[#12161F]'
              }`}
            >
              {pendingRequests.length}
            </p>
          </div>
        </div>

        {/* Sub-tab bar */}
        <div className="flex gap-5 overflow-x-auto px-6" role="tablist">
          {tabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(item.id)}
                className={`relative -mb-px inline-flex shrink-0 items-center gap-2 border-b-2 py-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-[#1D4ED8] text-[#1D4ED8]'
                    : 'border-transparent text-[#475569] hover:text-[#12161F]'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                      active
                        ? 'bg-blue-50 text-[#1D4ED8]'
                        : item.id === 'requests' && item.count > 0
                          ? 'bg-amber-50 text-[#B45309]'
                          : 'bg-slate-100 text-[#475569]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-slate-200 bg-white">
          <Spinner label="Đang tải dữ liệu kênh người bán..." />
        </div>
      ) : activeTab === 'selling' ? (
        sellingList.length === 0 ? (
          <EmptyState
            icon={Store}
            title="Chưa có sản phẩm đang mở bán"
            description="Bắt đầu đăng sản phẩm đầu tiên của bạn để tiếp cận hàng nghìn người tham gia đấu giá."
            action={
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Đăng sản phẩm mới</span>
              </button>
            }
          />
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {sellingList.map((product) => {
              const bidCount = Number(product.bidCount || 0);
              const imgSrc = resolveImageUrl(product.thumbnail || product.images?.[0]);
              const isDraft = String(product.status || '').toLowerCase() === 'draft';
              const hasOrderAction = Boolean(product.auctionEnded && product.highestBidder);

              return (
                <div
                  key={product.id}
                  className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <Link
                      to={`/products/${product.id}`}
                      className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={imgSrc}
                        alt={product.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isDraft ? (
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#475569]">
                            Bản nháp
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-[#15803D]">
                            Đang mở phiên
                          </span>
                        )}
                        <CountdownTimer endDate={product.endDate} variant="inline" />
                      </div>

                      <h2 className="mt-1.5 line-clamp-2 text-sm font-semibold text-[#12161F] sm:text-base">
                        <Link
                          to={`/products/${product.id}`}
                          className="transition-colors hover:text-[#1D4ED8]"
                        >
                          {product.title}
                        </Link>
                      </h2>

                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
                        <span>
                          Giá hiện tại:{' '}
                          <strong className="font-bold text-[#12161F]">
                            {formatCurrency(product.currentPrice)}
                          </strong>
                        </span>
                        <span>{bidCount} lượt đặt giá</span>
                        {product.highestBidder?.name && (
                          <span>
                            Dẫn đầu:{' '}
                            <strong className="font-medium text-[#12161F]">
                              {product.highestBidder.name}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    <button
                      type="button"
                      onClick={() => openAppendModal(product)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-[#12161F] transition-colors hover:bg-slate-50"
                    >
                      <FilePlus2 className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      <span>Bổ sung mô tả</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-[#12161F] transition-colors hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                      <span>Chỉnh sửa</span>
                    </button>

                    {hasOrderAction && (
                      <Link
                        to={`/orders/product/${product.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF]"
                      >
                        <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đơn hàng</span>
                      </Link>
                    )}

                    {bidCount === 0 && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(product)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Gỡ</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === 'sold' ? (
        dashboard.soldProducts.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title="Chưa có phiên đấu giá nào kết thúc"
            description="Các sản phẩm đã đóng phiên hoặc có người mua ngay sẽ hiển thị tại đây để bạn xác nhận thanh toán và giao hàng."
          />
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {dashboard.soldProducts.map((product) => {
              const imgSrc = resolveImageUrl(product.thumbnail || product.images?.[0]);
              const hasWinner = Boolean(product.highestBidder || product.order);
              const orderStatus = product.order?.status;
              const statusMeta = orderStatus
                ? ORDER_STATUS_META[orderStatus] || {
                    shortLabel: orderStatus,
                    badgeClass: 'bg-slate-100 text-[#475569] border-slate-200',
                  }
                : null;
              const finalPrice = product.order?.totalPrice ?? product.currentPrice;

              return (
                <div
                  key={product.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <Link
                      to={`/products/${product.id}`}
                      className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={imgSrc}
                        alt={product.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {statusMeta ? (
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.shortLabel}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#64748B]">
                            Không có lượt đặt giá
                          </span>
                        )}
                        {product.order && (
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                              product.order.hasRated
                                ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                                : 'border-slate-200 bg-[#F8F9FA] text-[#64748B]'
                            }`}
                          >
                            {product.order.hasRated ? 'Đã đánh giá người mua' : 'Chưa đánh giá'}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-1.5 line-clamp-2 text-sm font-semibold text-[#12161F] sm:text-base">
                        <Link
                          to={`/products/${product.id}`}
                          className="transition-colors hover:text-[#1D4ED8]"
                        >
                          {product.title}
                        </Link>
                      </h2>

                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
                        <span>
                          Giá chốt:{' '}
                          <strong className="font-bold text-[#12161F]">
                            {formatCurrency(finalPrice)}
                          </strong>
                        </span>
                        <span>
                          Người thắng:{' '}
                          <strong className="font-medium text-[#12161F]">
                            {product.highestBidder?.name || 'Chưa có người thắng'}
                          </strong>
                        </span>
                        <span>Kết thúc: {formatDate(product.endDate)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center sm:pl-4">
                    {hasWinner ? (
                      <Link
                        to={`/orders/product/${product.id}`}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-[#12161F] px-4 text-xs font-medium text-white transition-colors hover:bg-[#1E293B] sm:w-auto sm:text-sm"
                      >
                        <PackageCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Xử lý đơn hàng / Đánh giá</span>
                      </Link>
                    ) : (
                      <Link
                        to={`/products/${product.id}`}
                        className="inline-flex h-9 w-full items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50 sm:w-auto"
                      >
                        Xem chi tiết
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : activeTab === 'create' ? (
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-6 rounded-lg border border-slate-200 bg-white p-6"
          noValidate
        >
          <div>
            <h2 className="font-display text-lg font-bold text-[#12161F]">
              Đăng sản phẩm đấu giá mới
            </h2>
            <p className="mt-0.5 text-sm text-[#64748B]">
              Cung cấp đầy đủ thông tin sản phẩm, mức giá và tối thiểu 3 hình ảnh rõ nét.
            </p>
          </div>

          {createError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50/70 px-3.5 py-3 text-sm text-[#B91C1C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{createError}</span>
            </div>
          )}

          {/* Basic info */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="create-title" className="block text-sm font-medium text-[#12161F]">
                Tên sản phẩm (8–120 ký tự) <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="create-title"
                type="text"
                required
                minLength={8}
                maxLength={120}
                value={createForm.title}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ví dụ: Đồng hồ Omega Seamaster Automatic 1972 nguyên bản"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="create-category" className="block text-sm font-medium text-[#12161F]">
                Danh mục <span className="text-[#B91C1C]">*</span>
              </label>
              <select
                id="create-category"
                required
                value={createForm.categoryId}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, categoryId: e.target.value }))
                }
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="">Chọn danh mục</option>
                {categoryTree.map((parent) =>
                  Array.isArray(parent.children) && parent.children.length > 0 ? (
                    <optgroup key={parent.id} label={parent.name}>
                      <option value={parent.id}>{parent.name} (chung)</option>
                      {parent.children.map((child) => (
                        <option key={child.id} value={child.id}>
                          {child.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    <option key={parent.id} value={parent.id}>
                      {parent.name}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="create-short-desc" className="block text-sm font-medium text-[#12161F]">
              Mô tả ngắn (tùy chọn — tự trích từ mô tả chi tiết nếu để trống)
            </label>
            <input
              id="create-short-desc"
              type="text"
              maxLength={240}
              value={createForm.shortDescription}
              onChange={(e) =>
                setCreateForm((prev) => ({ ...prev, shortDescription: e.target.value }))
              }
              placeholder="Tóm tắt tình trạng, nguồn gốc, điểm nổi bật của sản phẩm"
              className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="block text-sm font-medium text-[#12161F]">
                Mô tả chi tiết <span className="text-[#B91C1C]">*</span>
              </label>
              <span
                className={`text-xs font-medium tabular-nums ${
                  plainFullDescLength >= 50 ? 'text-[#15803D]' : 'text-[#64748B]'
                }`}
              >
                {plainFullDescLength} / tối thiểu 50 ký tự
              </span>
            </div>
            <QuillEditor
              value={createForm.fullDescription}
              onChange={(html) => setCreateForm((prev) => ({ ...prev, fullDescription: html }))}
              placeholder="Mô tả rõ nguồn gốc, tình trạng thực tế, phụ kiện đi kèm, chính sách giao nhận..."
              minHeight={200}
            />
          </div>

          {/* Pricing */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="create-start-price"
                className="block text-sm font-medium text-[#12161F]"
              >
                Giá khởi điểm (VND) <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="create-start-price"
                type="number"
                min={1000}
                step={1000}
                required
                value={createForm.startPrice}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, startPrice: e.target.value }))}
                placeholder="1000000"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
              {formatPricePreview(createForm.startPrice) && (
                <p className="mt-1 text-xs font-medium text-[#475569] tabular-nums">
                  {formatPricePreview(createForm.startPrice)}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="create-step-price"
                className="block text-sm font-medium text-[#12161F]"
              >
                Bước giá (VND) <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="create-step-price"
                type="number"
                min={1000}
                step={1000}
                required
                value={createForm.stepPrice}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, stepPrice: e.target.value }))}
                placeholder="100000"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
              {formatPricePreview(createForm.stepPrice) && (
                <p className="mt-1 text-xs font-medium text-[#475569] tabular-nums">
                  {formatPricePreview(createForm.stepPrice)}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="create-buy-now"
                className="block text-sm font-medium text-[#12161F]"
              >
                Giá mua ngay (tùy chọn)
              </label>
              <input
                id="create-buy-now"
                type="number"
                min={1000}
                step={1000}
                value={createForm.buyNowPrice}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, buyNowPrice: e.target.value }))
                }
                placeholder="Để trống nếu không áp dụng"
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
              {formatPricePreview(createForm.buyNowPrice) && (
                <p className="mt-1 text-xs font-medium text-[#1D4ED8] tabular-nums">
                  {formatPricePreview(createForm.buyNowPrice)}
                </p>
              )}
            </div>
          </div>

          {/* Timing & Auto-extend */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-end-date" className="block text-sm font-medium text-[#12161F]">
                Thời điểm kết thúc đấu giá <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="create-end-date"
                type="datetime-local"
                required
                value={createForm.endDate}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                Thời lượng phiên hợp lệ từ 1 giờ đến tối đa 30 ngày.
              </p>
            </div>

            <div className="flex items-start gap-3 rounded-md border border-slate-200 bg-[#F8F9FA] p-3.5 sm:mt-6">
              <input
                id="create-auto-extend"
                type="checkbox"
                checked={createForm.autoExtend}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, autoExtend: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#12161F]"
              />
              <label htmlFor="create-auto-extend" className="cursor-pointer text-sm">
                <span className="block font-medium text-[#12161F]">
                  Bật tự động gia hạn phiên
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[#475569] tabular-nums">
                  Nếu có lượt trả giá mới trong{' '}
                  <strong>{dashboard.autoExtendSettings.triggerMinutes} phút</strong> cuối, phiên tự
                  động kéo dài thêm{' '}
                  <strong>{dashboard.autoExtendSettings.extendMinutes} phút</strong>.
                </span>
              </label>
            </div>
          </div>

          {/* Images (>= 3 required) */}
          <div className="space-y-4 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-[#12161F]">
                  Hình ảnh sản phẩm <span className="text-[#B91C1C]">*</span>
                </p>
                <p className="text-xs text-[#64748B]">
                  Ảnh đầu tiên sẽ làm ảnh đại diện phiên đấu giá. Chấp nhận JPG, PNG, WEBP, GIF (tối
                  đa 5MB/ảnh).
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  totalImagesCount >= 3
                    ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                    : 'border-amber-200 bg-amber-50 text-[#B45309]'
                }`}
              >
                {totalImagesCount} / tối thiểu 3 ảnh
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                addImageFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-7 text-center transition-colors ${
                dragActive
                  ? 'border-[#1D4ED8] bg-blue-50/50'
                  : 'border-slate-300 bg-[#F8F9FA] hover:border-slate-400'
              }`}
            >
              <Upload className="h-6 w-6 text-[#475569]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[#12161F]">
                Kéo thả ảnh vào đây hoặc nhấn để chọn tệp
              </p>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Có thể chọn nhiều ảnh cùng lúc (tối đa 10 ảnh tải lên)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={(e) => {
                  addImageFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {selectedFiles.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {selectedFiles.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="group relative aspect-[4/3] overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                  >
                    <img
                      src={entry.previewUrl}
                      alt={`Ảnh xem trước ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    {idx === 0 && (
                      <span className="absolute left-1.5 top-1.5 rounded bg-[#12161F]/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        Ảnh chính
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSelectedFile(entry.id);
                      }}
                      aria-label="Xóa ảnh này"
                      className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#12161F] shadow-sm transition-colors hover:bg-[#B91C1C] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label
                htmlFor="create-image-urls"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569]"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hoặc dán liên kết ảnh trực tiếp (mỗi dòng 1 URL http/https)</span>
              </label>
              <textarea
                id="create-image-urls"
                rows={3}
                value={createForm.imageUrlsText}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, imageUrlsText: e.target.value }))
                }
                placeholder={'https://example.com/photo-1.jpg\nhttps://example.com/photo-2.jpg'}
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#12161F] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={() => setActiveTab('selling')}
              className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={createSubmitting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#12161F] px-5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {createSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{createSubmitting ? 'Đang đăng sản phẩm...' : 'Đăng sản phẩm'}</span>
            </button>
          </div>
        </form>
      ) : (
        /* Bid Requests tab */
        <div className="space-y-5">
          {dashboard.bidRequests.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title="Chưa có yêu cầu duyệt người mua mới"
              description="Khi tài khoản mới (chưa có đánh giá) xin phép tham gia đặt giá trên sản phẩm của bạn, yêu cầu sẽ xuất hiện tại đây."
            />
          ) : (
            <>
              {pendingRequests.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#12161F]">
                    Đang chờ phê duyệt ({pendingRequests.length})
                  </h2>
                  {pendingRequests.map((req) => {
                    const rating = formatRating(req.bidderRatingPlus, req.bidderRatingMinus);
                    const busy = processingRequestId === req.id;
                    return (
                      <div
                        key={req.id}
                        className="rounded-lg border border-slate-200 bg-white p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#12161F]">
                                {req.bidderName}
                              </span>
                              <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-[#B45309]">
                                Chờ duyệt
                              </span>
                              <span className="text-xs text-[#64748B] tabular-nums">
                                {rating.label}
                              </span>
                            </div>
                            {req.bidderEmail && (
                              <p className="mt-0.5 text-xs text-[#64748B]">{req.bidderEmail}</p>
                            )}
                            <Link
                              to={`/products/${req.productId}`}
                              className="mt-1.5 inline-block text-sm font-medium text-[#1D4ED8] hover:underline"
                            >
                              Sản phẩm: {req.productTitle || `#${req.productId}`}
                            </Link>
                          </div>

                          <span className="inline-flex items-center gap-1 text-xs text-[#64748B] tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatDate(req.createdAt)}
                          </span>
                        </div>

                        {req.message && (
                          <div className="mt-3 rounded-md border border-slate-100 bg-[#F8F9FA] px-3.5 py-2.5 text-sm text-[#475569]">
                            &ldquo;{req.message}&rdquo;
                          </div>
                        )}

                        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={requestNotes[req.id] || ''}
                            onChange={(e) =>
                              setRequestNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            placeholder="Ghi chú phản hồi gửi cho người mua (tùy chọn)..."
                            className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleBidRequestAction(req.id, 'approve')}
                              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#15803D] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>Chấp thuận</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleBidRequestAction(req.id, 'reject')}
                              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-red-50 disabled:opacity-60"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {processedRequests.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#475569]">
                    Lịch sử đã xử lý ({processedRequests.length})
                  </h2>
                  <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    {processedRequests.map((req) => {
                      const approved = String(req.status || '').toLowerCase() === 'approved';
                      return (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#12161F]">
                                {req.bidderName}
                              </span>
                              <span
                                className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                                  approved
                                    ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                                    : 'border-red-200 bg-red-50 text-[#B91C1C]'
                                }`}
                              >
                                {approved ? 'Đã chấp thuận' : 'Đã từ chối'}
                              </span>
                            </div>
                            <Link
                              to={`/products/${req.productId}`}
                              className="mt-0.5 block truncate text-xs text-[#1D4ED8] hover:underline"
                            >
                              {req.productTitle || `Sản phẩm #${req.productId}`}
                            </Link>
                            {req.sellerNote && (
                              <p className="mt-1 text-xs text-[#475569]">
                                Ghi chú: {req.sellerNote}
                              </p>
                            )}
                          </div>
                          <span className="text-xs text-[#64748B] tabular-nums">
                            {formatDate(req.respondedAt || req.createdAt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal: Append Description */}
      <Modal
        open={Boolean(appendTarget)}
        onClose={() => !appendSubmitting && setAppendTarget(null)}
        title="Bổ sung mô tả sản phẩm"
        subtitle={appendTarget?.title}
        maxWidth="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAppendTarget(null)}
              disabled={appendSubmitting}
              className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleAppendSubmit}
              disabled={appendSubmitting}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B] disabled:opacity-60"
            >
              {appendSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Lưu nội dung bổ sung</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-md border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-[#1E3A8A]">
            Nội dung bổ sung sẽ được gắn mốc thời gian công khai phía dưới mô tả gốc (không ghi đè mô
            tả cũ) và tự động gửi email thông báo tới toàn bộ người đang theo dõi hoặc đã đặt giá.
          </div>

          <QuillEditor
            value={appendContent}
            onChange={setAppendContent}
            placeholder="Nhập thông tin bổ sung, giải đáp chi tiết tình trạng hoặc phụ kiện đi kèm..."
            minHeight={180}
          />
        </div>
      </Modal>

      {/* Modal: Edit Product */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => !editSubmitting && setEditTarget(null)}
        title="Chỉnh sửa thông tin sản phẩm"
        subtitle={editTarget?.title}
        maxWidth="max-w-xl"
      >
        {editTarget && (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {Number(editTarget.bidCount || 0) > 0 && (
              <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs leading-relaxed text-[#92400E]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
                <span>
                  Sản phẩm đã có <strong>{editTarget.bidCount}</strong> lượt đặt giá. Giá khởi điểm,
                  bước giá, giá mua ngay và thời gian kết thúc đã được khóa để đảm bảo công bằng.
                </span>
              </div>
            )}

            {editError && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50/70 px-3 py-2.5 text-sm text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-[#12161F]">Tên sản phẩm</label>
              <input
                type="text"
                required
                minLength={8}
                maxLength={120}
                value={editForm.title}
                onChange={(e) => setEditForm((prev) => ({ ...prev, title: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#12161F]">Danh mục</label>
              <select
                required
                value={editForm.categoryId}
                onChange={(e) => setEditForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="">Chọn danh mục</option>
                {categoryTree.map((parent) =>
                  Array.isArray(parent.children) && parent.children.length > 0 ? (
                    <optgroup key={parent.id} label={parent.name}>
                      <option value={parent.id}>{parent.name} (chung)</option>
                      {parent.children.map((child) => (
                        <option key={child.id} value={child.id}>
                          {child.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    <option key={parent.id} value={parent.id}>
                      {parent.name}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#12161F]">Mô tả ngắn</label>
              <textarea
                rows={2}
                required
                value={editForm.shortDescription}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, shortDescription: e.target.value }))
                }
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#475569]">
                  Giá khởi điểm (VND)
                </label>
                <input
                  type="number"
                  disabled={Number(editTarget.bidCount || 0) > 0}
                  value={editForm.startPrice}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, startPrice: e.target.value }))
                  }
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm tabular-nums disabled:bg-slate-100 disabled:text-[#64748B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569]">Bước giá (VND)</label>
                <input
                  type="number"
                  disabled={Number(editTarget.bidCount || 0) > 0}
                  value={editForm.stepPrice}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, stepPrice: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm tabular-nums disabled:bg-slate-100 disabled:text-[#64748B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569]">Giá mua ngay</label>
                <input
                  type="number"
                  disabled={Number(editTarget.bidCount || 0) > 0}
                  value={editForm.buyNowPrice}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, buyNowPrice: e.target.value }))
                  }
                  placeholder="Không áp dụng"
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm tabular-nums disabled:bg-slate-100 disabled:text-[#64748B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569]">
                Thời gian kết thúc
              </label>
              <input
                type="datetime-local"
                disabled={Number(editTarget.bidCount || 0) > 0}
                value={editForm.endDate}
                onChange={(e) => setEditForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums disabled:bg-slate-100 disabled:text-[#64748B]"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#12161F]">
              <input
                type="checkbox"
                checked={editForm.autoExtend}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, autoExtend: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 accent-[#12161F]"
              />
              <span>Tự động gia hạn khi có trả giá vào phút cuối</span>
            </label>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                disabled={editSubmitting}
                className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={editSubmitting}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B] disabled:opacity-60"
              >
                {editSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ConfirmModal: Delete product */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Gỡ sản phẩm khỏi sàn?"
        description={
          deleteTarget
            ? `Bạn có chắc chắn muốn gỡ "${deleteTarget.title}"? Sản phẩm sẽ không còn hiển thị trong danh mục đấu giá.`
            : ''
        }
        confirmLabel="Gỡ sản phẩm"
        tone="danger"
        loading={deleteSubmitting}
      />
    </div>
  );
}
