import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  ImagePlus,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  ORDER_STATUS_META,
  formatCurrency,
  formatDate,
  formatDateShort,
  formatRating,
  getSafeHttpUrl,
  resolveImageUrl,
} from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

const STEP_STATUS_ORDER = [
  'awaiting_payment_details',
  'payment_confirmed_awaiting_delivery',
  'delivery_confirmed_ready_to_rate',
  'transaction_completed',
];

const PAYMENT_METHODS = [
  'Chuyển khoản ngân hàng',
  'Ví điện tử (MoMo / ZaloPay)',
  'Thẻ nội địa / Quốc tế',
  'Thanh toán trực tiếp khi giao nhận',
];

function ImagePreviewGrid({ urls, onSelect }) {
  if (!Array.isArray(urls) || urls.length === 0) return null;
  return (
    <div className="mt-2.5 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
      {urls.map((rawUrl, index) => {
        const src = resolveImageUrl(rawUrl);
        return (
          <button
            key={`${rawUrl}-${index}`}
            type="button"
            onClick={() => onSelect(src)}
            className="group relative aspect-square overflow-hidden rounded-md border border-slate-200 bg-slate-50"
          >
            <img
              src={src}
              alt={`Chứng từ ${index + 1}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          </button>
        );
      })}
    </div>
  );
}

export function OrderFulfillmentPage() {
  const { orderId, productId } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Buyer payment form
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [shippingAddress, setShippingAddress] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [invoiceFiles, setInvoiceFiles] = useState([]); // [{ file, previewUrl }]
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Step 2: Seller shipment form
  const [carrier, setCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [shippingDate, setShippingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [invoiceUrl, setInvoiceUrl] = useState('');
  const [shipmentFiles, setShipmentFiles] = useState([]); // [{ file, previewUrl }]
  const [submittingShipment, setSubmittingShipment] = useState(false);

  // Step 3: Delivery confirmation
  const [deliveryConfirmOpen, setDeliveryConfirmOpen] = useState(false);
  const [submittingDelivery, setSubmittingDelivery] = useState(false);

  // Step 4: Rating form
  const [ratingScore, setRatingScore] = useState(1);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  // Seller cancel order
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('Người thắng không thanh toán');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef(null);

  // Lightbox image
  const [previewImageUrl, setPreviewImageUrl] = useState(null);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      invoiceFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      shipmentFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncRatingForm = useCallback((payload) => {
    const isBuyer = Boolean(payload?.permissions?.isBuyer);
    const existing = isBuyer
      ? payload?.order?.ratings?.buyerToSeller
      : payload?.order?.ratings?.sellerToBuyer;
    if (existing) {
      setRatingScore(existing.score === -1 ? -1 : 1);
      setRatingComment(existing.comment || '');
    }
  }, []);

  const fetchOrder = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError('');
      } else {
        setRefreshing(true);
      }
      try {
        const endpoint = productId
          ? `/api/orders/by-product/${productId}`
          : `/api/orders/${orderId}`;
        const res = await api.get(endpoint);
        setData(res);
        syncRatingForm(res);
        if (user?.address && !shippingAddress) {
          setShippingAddress(user.address);
        }
      } catch (err) {
        if (!silent) {
          setError(err?.message || 'Không thể tải thông tin đơn hàng.');
        } else {
          toast.error(err?.message || 'Không thể làm mới dữ liệu đơn hàng.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orderId, productId, syncRatingForm, toast, user?.address, shippingAddress]
  );

  useEffect(() => {
    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, productId]);

  const order = data?.order || null;
  const product = data?.product || null;
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  const permissions = data?.permissions || {};
  const chatMessages = Array.isArray(order?.chatMessages) ? order.chatMessages : [];

  useEffect(() => {
    if (chatMessages.length > 0 && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [chatMessages.length]);

  const currentStepIndex = useMemo(() => {
    if (!order?.status) return 0;
    const idx = STEP_STATUS_ORDER.indexOf(order.status);
    return idx >= 0 ? idx : 0;
  }, [order?.status]);

  const handleSelectFiles = (event, currentList, setter, maxCount = 5) => {
    const selected = Array.from(event.target.files || []);
    if (selected.length === 0) return;

    const remaining = maxCount - currentList.length;
    if (remaining <= 0) {
      toast.info(`Tối đa ${maxCount} ảnh cho mỗi mục tải lên.`);
      event.target.value = '';
      return;
    }

    const accepted = selected.slice(0, remaining).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setter((prev) => [...prev, ...accepted]);
    event.target.value = '';
  };

  const handleRemoveFile = (index, setter) => {
    setter((prev) => {
      const target = prev[index];
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmitPayment = async (event) => {
    event.preventDefault();
    if (!order || submittingPayment) return;

    if (!paymentMethod.trim() || !shippingAddress.trim()) {
      toast.error('Vui lòng nhập phương thức thanh toán và địa chỉ giao hàng.');
      return;
    }
    if (invoiceFiles.length === 0) {
      toast.error('Vui lòng tải lên ít nhất 1 ảnh hóa đơn hoặc biên lai chuyển khoản.');
      return;
    }

    setSubmittingPayment(true);
    try {
      const formData = new FormData();
      formData.append('paymentMethod', paymentMethod.trim());
      formData.append('shippingAddress', shippingAddress.trim());
      if (billingAddress.trim()) {
        formData.append('billingAddress', billingAddress.trim());
      }
      if (paymentNote.trim()) {
        formData.append('note', paymentNote.trim());
      }
      invoiceFiles.forEach((item) => {
        formData.append('invoiceImages', item.file);
      });

      const res = await api.upload(`/api/orders/${order.id}/payment-details`, formData);
      invoiceFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setInvoiceFiles([]);
      setData(res);
      syncRatingForm(res);
      toast.success(res?.message || 'Đã gửi thông tin thanh toán thành công.');
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi thông tin thanh toán.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleSubmitShipment = async (event) => {
    event.preventDefault();
    if (!order || submittingShipment) return;

    setSubmittingShipment(true);
    try {
      const formData = new FormData();
      if (carrier.trim()) formData.append('carrier', carrier.trim());
      if (trackingNumber.trim()) formData.append('trackingNumber', trackingNumber.trim());
      if (shippingDate) formData.append('shippingDate', shippingDate);
      if (invoiceUrl.trim()) formData.append('invoiceUrl', invoiceUrl.trim());
      shipmentFiles.forEach((item) => {
        formData.append('shipmentProofImages', item.file);
      });

      const res = await api.upload(`/api/orders/${order.id}/payment-confirmation`, formData);
      shipmentFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setShipmentFiles([]);
      setData(res);
      syncRatingForm(res);
      toast.success(res?.message || 'Đã xác nhận thanh toán và cập nhật vận chuyển.');
    } catch (err) {
      toast.error(err?.message || 'Không thể xác nhận thanh toán và giao hàng.');
    } finally {
      setSubmittingShipment(false);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!order || submittingDelivery) return;
    setSubmittingDelivery(true);
    try {
      const res = await api.post(`/api/orders/${order.id}/delivery-confirmation`, {});
      setDeliveryConfirmOpen(false);
      setData(res);
      syncRatingForm(res);
      toast.success(res?.message || 'Đã xác nhận nhận hàng thành công.');
    } catch (err) {
      toast.error(err?.message || 'Không thể xác nhận đã nhận hàng.');
    } finally {
      setSubmittingDelivery(false);
    }
  };

  const handleSubmitRating = async (event) => {
    event.preventDefault();
    if (!order || submittingRating) return;
    setSubmittingRating(true);
    try {
      const res = await api.post(`/api/orders/${order.id}/feedback`, {
        score: ratingScore,
        comment: ratingComment.trim(),
      });
      setData(res);
      syncRatingForm(res);
      toast.success(res?.message || 'Đã lưu đánh giá giao dịch.');
    } catch (err) {
      toast.error(err?.message || 'Không thể lưu đánh giá.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!order || submittingCancel) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      toast.error('Vui lòng nhập lý do hủy giao dịch.');
      return;
    }
    setSubmittingCancel(true);
    try {
      const res = await api.post(`/api/orders/${order.id}/cancel`, {
        reason: trimmed,
      });
      setCancelModalOpen(false);
      setData(res);
      toast.success(res?.message || 'Đã hủy giao dịch.');
    } catch (err) {
      toast.error(err?.message || 'Không thể hủy giao dịch.');
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleSendChat = async (event) => {
    event.preventDefault();
    if (!order || sendingChat) return;
    const text = chatInput.trim();
    if (!text) return;

    setSendingChat(true);
    try {
      const res = await api.post(`/api/orders/${order.id}/chat`, { message: text });
      setChatInput('');
      setData(res);
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi tin nhắn.');
    } finally {
      setSendingChat(false);
    }
  };

  if (loading) {
    return <Spinner fullPage label="Đang tải thông tin đơn hàng..." />;
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <EmptyState
          icon={AlertCircle}
          title="Không thể truy cập đơn hàng"
          description={error || 'Đơn hàng không tồn tại hoặc bạn không phải bên tham gia giao dịch này.'}
          action={
            <Link
              to="/products"
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white hover:bg-[#1E293B]"
            >
              Quay lại sàn đấu giá
            </Link>
          }
        />
      </div>
    );
  }

  const statusMeta = ORDER_STATUS_META[order.status] || {
    label: order.statusLabel || 'Đang xử lý',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  const buyerRatingInfo = order.buyer
    ? formatRating(order.buyer.ratingPlus, order.buyer.ratingMinus)
    : null;
  const sellerRatingInfo = order.seller
    ? formatRating(order.seller.ratingPlus, order.seller.ratingMinus)
    : null;

  const myExistingRating = permissions.isBuyer
    ? order.ratings?.buyerToSeller
    : order.ratings?.sellerToBuyer;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Header & Product Summary Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <Link
              to={`/products/${order.productId}`}
              className="h-18 w-22 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
            >
              <img
                src={resolveImageUrl(product?.thumbnail || product?.images?.[0])}
                alt={product?.title || `Đơn hàng #${order.id}`}
                className="h-full w-full object-cover"
              />
            </Link>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                  Đơn hàng #{order.id}
                </span>
                <span
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                >
                  {order.statusLabel || statusMeta.label}
                </span>
              </div>

              <h1 className="mt-1 text-lg font-bold leading-snug text-[#12161F] sm:text-xl">
                <Link
                  to={`/products/${order.productId}`}
                  className="transition-colors hover:text-[#1D4ED8]"
                >
                  {product?.title || `Sản phẩm #${order.productId}`}
                </Link>
              </h1>

              <p className="mt-1 text-base font-bold text-[#1D4ED8] tabular-nums">
                Giá trúng: {formatCurrency(order.totalPrice)}
              </p>
            </div>
          </div>

          {/* Parties Summary */}
          <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="text-xs">
              <p className="text-[#64748B]">
                Người thắng đấu giá {permissions.isBuyer ? '(Bạn)' : ''}
              </p>
              {order.buyer?.id ? (
                <Link
                  to={`/users/${order.buyer.id}/ratings`}
                  className="mt-0.5 block font-semibold text-[#12161F] hover:text-[#1D4ED8]"
                >
                  {order.buyer.name || `Người dùng #${order.buyer.id}`}
                </Link>
              ) : (
                <p className="mt-0.5 font-semibold text-[#12161F]">—</p>
              )}
              {buyerRatingInfo && (
                <p className="mt-0.5 text-[#64748B] tabular-nums">{buyerRatingInfo.label}</p>
              )}
            </div>

            <div className="text-xs">
              <p className="text-[#64748B]">
                Người bán {permissions.isSeller ? '(Bạn)' : ''}
              </p>
              {order.seller?.id ? (
                <Link
                  to={`/users/${order.seller.id}/ratings`}
                  className="mt-0.5 block font-semibold text-[#12161F] hover:text-[#1D4ED8]"
                >
                  {order.seller.name || `Người dùng #${order.seller.id}`}
                </Link>
              ) : (
                <p className="mt-0.5 font-semibold text-[#12161F]">—</p>
              )}
              {sellerRatingInfo && (
                <p className="mt-0.5 text-[#64748B] tabular-nums">{sellerRatingInfo.label}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cancellation Banner OR 4-Step Fulfillment Stepper */}
      {permissions.isCanceled ? (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-[#B91C1C]"
        >
          <Ban className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-[#991B1B]">
              Giao dịch đã bị người bán hủy
            </h2>
            <p className="mt-1 text-sm text-[#7F1D1D]">
              Lý do: {order.cancelReason || 'Người thắng không thanh toán.'}
            </p>
            <p className="mt-1 text-xs text-[#7F1D1D] tabular-nums">
              Cập nhật lúc {formatDate(order.updatedAt)} · Hệ thống đã ghi nhận đánh giá -1 cho người thắng.
            </p>
          </div>
        </div>
      ) : (
        <section
          aria-label="Tiến độ hoàn tất đơn hàng"
          className="mt-6 rounded-lg border border-slate-200 bg-white p-5"
        >
          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, idx) => {
              const isCompleted =
                idx < currentStepIndex ||
                (order.status === 'transaction_completed' &&
                  idx === 3 &&
                  Boolean(order.ratings?.buyerToSeller && order.ratings?.sellerToBuyer));
              const isCurrent = idx === currentStepIndex && !isCompleted;

              return (
                <li
                  key={step.id}
                  className={`flex items-start gap-3 rounded-md border p-3.5 ${
                    isCurrent
                      ? 'border-[#1D4ED8] bg-blue-50/50'
                      : isCompleted
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-[#F8F9FA]'
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                      isCompleted
                        ? 'bg-[#15803D] text-white'
                        : isCurrent
                          ? 'bg-[#1D4ED8] text-white'
                          : 'border border-slate-300 bg-white text-[#64748B]'
                    }`}
                  >
                    {isCompleted ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#12161F]">{step.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                      {step.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Main 2-Column Layout: Fulfillment Steps (7 cols) + Order Chat (5 cols) */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Step Forms & Submitted Records */}
        <div className="space-y-6 lg:col-span-7">
          {/* STEP 1: Payment Details & Shipping Address */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#12161F]">
                  Bước 1. Thanh toán & Địa chỉ nhận hàng
                </h2>
              </div>
              {order.invoice && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Đã gửi
                </span>
              )}
            </div>

            {permissions.canSubmitPayment ? (
              <form onSubmit={handleSubmitPayment} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="payment-method"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Phương thức thanh toán
                  </label>
                  <select
                    id="payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="shipping-address"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Địa chỉ giao hàng <span className="text-[#B91C1C]">*</span>
                  </label>
                  <input
                    id="shipping-address"
                    type="text"
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="billing-address"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Địa chỉ thanh toán / xuất hóa đơn (tùy chọn)
                  </label>
                  <input
                    id="billing-address"
                    type="text"
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                    placeholder="Để trống nếu giống địa chỉ giao hàng"
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="payment-note"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Ghi chú cho người bán
                  </label>
                  <textarea
                    id="payment-note"
                    rows={2}
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="Ví dụ: Mã giao dịch chuyển khoản, khung giờ nhận hàng thuận tiện..."
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                {/* Multi-file Invoice Image Uploader */}
                <div>
                  <span className="block text-sm font-medium text-[#12161F]">
                    Ảnh hóa đơn / biên lai chuyển khoản (1–5 ảnh){' '}
                    <span className="text-[#B91C1C]">*</span>
                  </span>
                  <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-[#F8F9FA] px-4 py-4 text-sm font-medium text-[#475569] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]">
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn ảnh chứng từ ({invoiceFiles.length}/5)</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) =>
                        handleSelectFiles(e, invoiceFiles, setInvoiceFiles, 5)
                      }
                      className="sr-only"
                    />
                  </label>

                  {invoiceFiles.length > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                      {invoiceFiles.map((item, idx) => (
                        <div
                          key={item.previewUrl}
                          className="relative aspect-square overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                        >
                          <img
                            src={item.previewUrl}
                            alt={`Hóa đơn ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(idx, setInvoiceFiles)}
                            aria-label="Xóa ảnh"
                            className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#12161F]/80 text-white hover:bg-[#B91C1C]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submittingPayment}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-[#1D4ED8] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {submittingPayment
                    ? 'Đang gửi thông tin...'
                    : 'Gửi thông tin thanh toán'}
                </button>
              </form>
            ) : order.invoice ? (
              <div className="mt-4 space-y-3 text-sm">
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#64748B]">Phương thức thanh toán</dt>
                    <dd className="mt-0.5 font-medium text-[#12161F]">
                      {order.invoice.paymentMethod || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Thời gian gửi</dt>
                    <dd className="mt-0.5 font-medium text-[#12161F] tabular-nums">
                      {formatDate(order.invoice.createdAt)}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#64748B]">Địa chỉ giao hàng</dt>
                    <dd className="mt-0.5 font-medium text-[#12161F]">
                      {order.invoice.shippingAddress || '—'}
                    </dd>
                  </div>
                  {order.invoice.billingAddress && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-[#64748B]">Địa chỉ hóa đơn</dt>
                      <dd className="mt-0.5 font-medium text-[#12161F]">
                        {order.invoice.billingAddress}
                      </dd>
                    </div>
                  )}
                  {order.invoice.note && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-[#64748B]">Ghi chú</dt>
                      <dd className="mt-0.5 text-[#334155]">{order.invoice.note}</dd>
                    </div>
                  )}
                </dl>

                {order.invoice.paymentProofFiles?.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-medium text-[#64748B]">
                      Ảnh hóa đơn đính kèm (nhấn để phóng to)
                    </p>
                    <ImagePreviewGrid
                      urls={order.invoice.paymentProofFiles}
                      onSelect={setPreviewImageUrl}
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#64748B]">
                Đang chờ người thắng đấu giá cung cấp địa chỉ nhận hàng và biên lai thanh toán.
              </p>
            )}
          </section>

          {/* STEP 2: Seller Confirm Payment & Shipment */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#12161F]">
                  Bước 2. Xác nhận thanh toán & Vận chuyển
                </h2>
              </div>
              {order.shipment && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Đã gửi hàng
                </span>
              )}
            </div>

            {permissions.canSellerConfirmShipment ? (
              <form onSubmit={handleSubmitShipment} className="mt-4 space-y-4">
                <p className="text-sm text-[#475569]">
                  Kiểm tra biên lai thanh toán ở Bước 1, sau đó xác nhận đã nhận tiền và cập nhật thông tin vận đơn giao hàng.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="shipment-carrier"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Đơn vị vận chuyển
                    </label>
                    <input
                      id="shipment-carrier"
                      type="text"
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      placeholder="Ví dụ: Giao Hàng Nhanh, Viettel Post"
                      className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="shipment-tracking"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Mã vận đơn
                    </label>
                    <input
                      id="shipment-tracking"
                      type="text"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="Nhập mã vận đơn theo dõi"
                      className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="shipment-date"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Ngày gửi hàng
                    </label>
                    <input
                      id="shipment-date"
                      type="date"
                      value={shippingDate}
                      onChange={(e) => setShippingDate(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="shipment-invoice-url"
                      className="block text-sm font-medium text-[#12161F]"
                    >
                      Liên kết hóa đơn / theo dõi (tùy chọn)
                    </label>
                    <input
                      id="shipment-invoice-url"
                      type="url"
                      value={invoiceUrl}
                      onChange={(e) => setInvoiceUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-medium text-[#12161F]">
                    Ảnh phiếu gửi hàng / chứng từ vận chuyển (tùy chọn, tối đa 5 ảnh)
                  </span>
                  <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-[#F8F9FA] px-4 py-3.5 text-sm font-medium text-[#475569] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]">
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Chọn ảnh vận đơn ({shipmentFiles.length}/5)</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) =>
                        handleSelectFiles(e, shipmentFiles, setShipmentFiles, 5)
                      }
                      className="sr-only"
                    />
                  </label>

                  {shipmentFiles.length > 0 && (
                    <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                      {shipmentFiles.map((item, idx) => (
                        <div
                          key={item.previewUrl}
                          className="relative aspect-square overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                        >
                          <img
                            src={item.previewUrl}
                            alt={`Chứng từ giao hàng ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(idx, setShipmentFiles)}
                            aria-label="Xóa ảnh"
                            className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#12161F]/80 text-white hover:bg-[#B91C1C]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submittingShipment}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-[#1D4ED8] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {submittingShipment
                    ? 'Đang xác nhận...'
                    : 'Xác nhận đã nhận tiền & gửi hàng'}
                </button>
              </form>
            ) : order.shipment ? (
              <div className="mt-4 space-y-3 text-sm">
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#64748B]">Đơn vị vận chuyển</dt>
                    <dd className="mt-0.5 font-medium text-[#12161F]">
                      {order.shipment.carrier || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Mã vận đơn</dt>
                    <dd className="mt-0.5 font-semibold text-[#12161F] tabular-nums">
                      {order.shipment.trackingNumber || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#64748B]">Ngày gửi hàng</dt>
                    <dd className="mt-0.5 font-medium text-[#12161F] tabular-nums">
                      {formatDateShort(order.shipment.shippingDate || order.shipment.createdAt)}
                    </dd>
                  </div>
                  {getSafeHttpUrl(order.shipment.invoiceUrl) && (
                    <div>
                      <dt className="text-xs text-[#64748B]">Liên kết chứng từ</dt>
                      <dd className="mt-0.5">
                        <a
                          href={getSafeHttpUrl(order.shipment.invoiceUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          <span>Mở liên kết</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>

                {order.shipment.proofImages?.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-medium text-[#64748B]">
                      Ảnh chứng từ vận chuyển (nhấn để phóng to)
                    </p>
                    <ImagePreviewGrid
                      urls={order.shipment.proofImages}
                      onSelect={setPreviewImageUrl}
                    />
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#64748B]">
                {order.status === 'awaiting_payment_details'
                  ? 'Bước này sẽ mở sau khi người mua gửi thông tin thanh toán.'
                  : 'Đang chờ người bán xác nhận đã nhận tiền và cập nhật thông tin vận chuyển.'}
              </p>
            )}
          </section>

          {/* STEP 3: Buyer Confirm Delivery */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#12161F]">
                  Bước 3. Xác nhận nhận hàng
                </h2>
              </div>
              {order.status === 'transaction_completed' && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Đã nhận hàng
                </span>
              )}
            </div>

            {permissions.canBuyerConfirmDelivery ? (
              <div className="mt-4">
                <p className="text-sm leading-relaxed text-[#475569]">
                  Khi đã nhận được sản phẩm đúng mô tả, vui lòng xác nhận đã nhận hàng để hoàn tất đơn hàng và mở mục đánh giá cho cả hai bên.
                </p>
                <button
                  type="button"
                  onClick={() => setDeliveryConfirmOpen(true)}
                  disabled={submittingDelivery}
                  className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-[#15803D] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
                >
                  Xác nhận đã nhận hàng
                </button>
              </div>
            ) : order.status === 'transaction_completed' ? (
              <p className="mt-4 text-sm text-[#475569]">
                Người mua đã xác nhận nhận hàng thành công. Giao dịch đã hoàn tất.
              </p>
            ) : (
              <p className="mt-4 text-sm text-[#64748B]">
                {order.status === 'delivery_confirmed_ready_to_rate'
                  ? 'Đang chờ người mua xác nhận đã nhận hàng.'
                  : 'Bước này sẽ mở sau khi người bán cập nhật vận chuyển.'}
              </p>
            )}
          </section>

          {/* STEP 4: Transaction Ratings */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Star className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#12161F]">
                Bước 4. Đánh giá giao dịch
              </h2>
            </div>

            {permissions.canRate ? (
              <form onSubmit={handleSubmitRating} className="mt-4 space-y-4">
                <p className="text-sm text-[#475569]">
                  {myExistingRating
                    ? 'Bạn có thể cập nhật lại điểm đánh giá và nhận xét bất cứ lúc nào.'
                    : `Đánh giá trải nghiệm giao dịch với ${
                        permissions.isBuyer ? 'người bán' : 'người mua'
                      }.`}
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRatingScore(1)}
                    aria-pressed={ratingScore === 1}
                    className={`flex h-11 items-center justify-center gap-2 rounded-md border text-sm font-semibold transition-colors ${
                      ratingScore === 1
                        ? 'border-[#15803D] bg-emerald-50 text-[#15803D]'
                        : 'border-slate-300 bg-white text-[#475569] hover:border-slate-400'
                    }`}
                  >
                    <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                    <span>+1 (Hài lòng)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRatingScore(-1)}
                    aria-pressed={ratingScore === -1}
                    className={`flex h-11 items-center justify-center gap-2 rounded-md border text-sm font-semibold transition-colors ${
                      ratingScore === -1
                        ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                        : 'border-slate-300 bg-white text-[#475569] hover:border-slate-400'
                    }`}
                  >
                    <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                    <span>-1 (Không hài lòng)</span>
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="rating-comment"
                    className="block text-sm font-medium text-[#12161F]"
                  >
                    Nhận xét ngắn
                  </label>
                  <textarea
                    id="rating-comment"
                    rows={3}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="Chia sẻ nhận xét về tốc độ thanh toán, đóng gói hoặc giao nhận..."
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingRating}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-[#12161F] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                >
                  {submittingRating ? 'Đang lưu...' : 'Lưu đánh giá'}
                </button>
              </form>
            ) : !permissions.isCanceled ? (
              <p className="mt-4 text-sm text-[#64748B]">
                Mục đánh giá sẽ mở ngay khi người mua xác nhận đã nhận hàng.
              </p>
            ) : null}

            {/* Display Both Parties' Current Ratings */}
            {(order.ratings?.buyerToSeller || order.ratings?.sellerToBuyer) && (
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
                <div className="rounded-md border border-slate-200 bg-[#F8F9FA] p-3.5">
                  <p className="text-xs font-semibold text-[#64748B]">
                    Người mua đánh giá người bán
                  </p>
                  {order.ratings?.buyerToSeller ? (
                    <div className="mt-2">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-bold tabular-nums ${
                          order.ratings.buyerToSeller.score > 0
                            ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                            : 'border-red-200 bg-red-50 text-[#B91C1C]'
                        }`}
                      >
                        {order.ratings.buyerToSeller.score > 0 ? '+1 Hài lòng' : '-1 Không hài lòng'}
                      </span>
                      {order.ratings.buyerToSeller.comment && (
                        <p className="mt-2 text-sm text-[#334155]">
                          {order.ratings.buyerToSeller.comment}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-[#64748B] tabular-nums">
                        {formatDate(order.ratings.buyerToSeller.updatedAt)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#64748B]">Chưa có đánh giá.</p>
                  )}
                </div>

                <div className="rounded-md border border-slate-200 bg-[#F8F9FA] p-3.5">
                  <p className="text-xs font-semibold text-[#64748B]">
                    Người bán đánh giá người mua
                  </p>
                  {order.ratings?.sellerToBuyer ? (
                    <div className="mt-2">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-bold tabular-nums ${
                          order.ratings.sellerToBuyer.score > 0
                            ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                            : 'border-red-200 bg-red-50 text-[#B91C1C]'
                        }`}
                      >
                        {order.ratings.sellerToBuyer.score > 0 ? '+1 Hài lòng' : '-1 Không hài lòng'}
                      </span>
                      {order.ratings.sellerToBuyer.comment && (
                        <p className="mt-2 text-sm text-[#334155]">
                          {order.ratings.sellerToBuyer.comment}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-[#64748B] tabular-nums">
                        {formatDate(order.ratings.sellerToBuyer.updatedAt)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#64748B]">Chưa có đánh giá.</p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Seller Cancel Transaction */}
          {permissions.canCancelOrder && (
            <section className="flex flex-col gap-3 rounded-lg border border-red-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#991B1B]">Hủy giao dịch</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#475569]">
                  Chỉ sử dụng khi người thắng không thanh toán theo thỏa thuận. Thao tác này sẽ đóng đơn và ghi nhận đánh giá -1 cho người thắng.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(true)}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-red-300 bg-white px-4 text-sm font-semibold text-[#B91C1C] transition-colors hover:bg-red-50"
              >
                Hủy giao dịch
              </button>
            </section>
          )}
        </div>

        {/* Right: Sticky Order Chat Panel */}
        <aside className="lg:col-span-5">
          <div className="sticky top-22 flex h-[560px] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#F8F9FA] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#12161F]">Trao đổi đơn hàng</h2>
              </div>
              <button
                type="button"
                onClick={() => fetchOrder({ silent: true })}
                disabled={refreshing}
                aria-label="Làm mới tin nhắn"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:border-slate-300 hover:text-[#12161F] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Làm mới</span>
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {chatMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <MessageSquare className="h-8 w-8 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 text-sm font-medium text-[#475569]">
                    Chưa có tin nhắn nào
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-[#64748B]">
                    Trao đổi trực tiếp thông tin chuyển khoản, địa chỉ và thời gian giao hàng với đối tác tại đây.
                  </p>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isMine =
                    Boolean(user?.id) && String(msg.senderId) === String(user.id);
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-1 text-[11px] text-[#64748B]">
                        {isMine ? 'Bạn' : msg.senderName} ·{' '}
                        <span className="tabular-nums">{formatDate(msg.createdAt)}</span>
                      </span>
                      <div
                        className={`max-w-[85%] whitespace-pre-line rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                          isMine
                            ? 'bg-[#1D4ED8] text-white'
                            : 'border border-slate-200 bg-[#F8F9FA] text-[#12161F]'
                        }`}
                      >
                        {msg.message}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="flex items-center gap-2 border-t border-slate-200 bg-[#F8F9FA] p-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Nhập tin nhắn gửi đối tác..."
                aria-label="Nội dung tin nhắn đơn hàng"
                className="h-10 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                aria-label="Gửi tin nhắn"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#12161F] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Gửi</span>
              </button>
            </form>
          </div>
        </aside>
      </div>

      {/* Confirm Delivery Modal */}
      <ConfirmModal
        open={deliveryConfirmOpen}
        onClose={() => setDeliveryConfirmOpen(false)}
        onConfirm={handleConfirmDelivery}
        loading={submittingDelivery}
        title="Xác nhận đã nhận hàng"
        description="Bạn xác nhận đã nhận đủ hàng và đúng với mô tả sản phẩm? Sau bước này, đơn hàng sẽ chuyển sang trạng thái hoàn tất để hai bên đánh giá."
        confirmLabel="Xác nhận đã nhận hàng"
      />

      {/* Cancel Order Modal */}
      <ConfirmModal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        onConfirm={handleCancelOrder}
        loading={submittingCancel}
        tone="danger"
        title="Hủy giao dịch đơn hàng"
        description="Giao dịch sẽ bị hủy vĩnh viễn và hệ thống tự động ghi nhận điểm đánh giá -1 kèm lý do bên dưới cho người thắng đấu giá."
        confirmLabel="Xác nhận hủy giao dịch"
      >
        <label className="block text-xs font-medium text-[#475569]">
          Lý do hủy giao dịch <span className="text-[#B91C1C]">*</span>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
          />
        </label>
      </ConfirmModal>

      {/* Lightbox Image Preview Modal */}
      <Modal
        open={Boolean(previewImageUrl)}
        onClose={() => setPreviewImageUrl(null)}
        title="Ảnh chứng từ giao dịch"
        maxWidth="max-w-3xl"
      >
        {previewImageUrl && (
          <div className="flex justify-center bg-slate-50 p-2">
            <img
              src={previewImageUrl}
              alt="Ảnh chứng từ phóng to"
              className="max-h-[70vh] w-auto rounded object-contain"
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default OrderFulfillmentPage;
