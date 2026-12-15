import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilePlus2,
  Gavel,
  Heart,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  formatCurrency,
  formatDate,
  formatRating,
  resolveImageUrl,
  sanitizeRichHtml,
} from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ProductCard } from '../../components/ProductCard';
import { CountdownTimer } from '../../components/CountdownTimer';
import { Modal } from '../../components/Modal';
import { ConfirmModal } from '../../components/ConfirmModal';
import { QuillEditor } from '../../components/QuillEditor';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';

function parseCurrencyInput(raw) {
  if (typeof raw === 'number') return raw;
  const cleaned = String(raw || '').replace(/[^\d]/g, '');
  if (!cleaned) return NaN;
  return Number(cleaned);
}

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isWatching, toggleWatchlist } = useAuth();
  const toast = useToast();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Gallery state
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  // Watchlist toggle state
  const [watchPending, setWatchPending] = useState(false);

  // Bidding controls state
  const [bidTab, setBidTab] = useState('manual'); // 'manual' | 'auto'
  const [bidAmountInput, setBidAmountInput] = useState('');
  const [autoMaxInput, setAutoMaxInput] = useState('');
  const [bidConfirmOpen, setBidConfirmOpen] = useState(false);
  const [autoBidConfirmOpen, setAutoBidConfirmOpen] = useState(false);
  const [cancelAutoBidOpen, setCancelAutoBidOpen] = useState(false);
  const [buyNowConfirmOpen, setBuyNowConfirmOpen] = useState(false);
  const [submittingBid, setSubmittingBid] = useState(false);
  const [submittingAutoBid, setSubmittingAutoBid] = useState(false);
  const [submittingBuyNow, setSubmittingBuyNow] = useState(false);

  // Approval request state
  const [approvalMessage, setApprovalMessage] = useState('');
  const [submittingApproval, setSubmittingApproval] = useState(false);

  // Lower sections tab
  const [activeSectionTab, setActiveSectionTab] = useState('description'); // 'description' | 'bids' | 'qa'

  // Seller append description modal
  const [appendModalOpen, setAppendModalOpen] = useState(false);
  const [appendContent, setAppendContent] = useState('');
  const [submittingAppend, setSubmittingAppend] = useState(false);

  // Seller reject/unreject bidder modal
  const [rejectTarget, setRejectTarget] = useState(null); // { bidderId, userName }
  const [rejectReason, setRejectReason] = useState('');
  const [submittingReject, setSubmittingReject] = useState(false);
  const [unrejectingId, setUnrejectingId] = useState(null);

  // Q&A state
  const [questionInput, setQuestionInput] = useState('');
  const [submittingQuestion, setSubmittingQuestion] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [submittingAnswerId, setSubmittingAnswerId] = useState(null);

  const loadProduct = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const res = await api.get(`/api/products/${id}`);
        setDetail(res);
        const suggested = Number(res?.bidContext?.suggestedBid || 0);
        if (suggested > 0) {
          setBidAmountInput(String(suggested));
          setAutoMaxInput((prev) => {
            if (res?.autoBid?.maxPrice) return String(res.autoBid.maxPrice);
            return prev ? prev : String(suggested);
          });
        }
        return res;
      } catch (err) {
        if (!silent) {
          setError(err?.message || 'Không thể tải thông tin sản phẩm.');
        }
        return null;
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    setActiveImageIdx(0);
    setBidTab('manual');
    setActiveSectionTab('description');
    setAutoMaxInput('');
    loadProduct();
  }, [id, loadProduct]);

  const product = detail?.product || null;
  const relatedProducts = Array.isArray(detail?.relatedProducts) ? detail.relatedProducts : [];
  const bidContext = detail?.bidContext || null;
  const buyNowContext = detail?.buyNowContext || null;
  const autoBid = detail?.autoBid || null;
  const auctionClosed = Boolean(detail?.auctionClosed);
  const auctionClosedReason = detail?.auctionClosedReason || '';
  const isSellerOfProduct = Boolean(detail?.isSellerOfProduct);
  const isWinner = Boolean(detail?.isWinner);
  const orderId = detail?.orderId || null;

  const images = useMemo(() => {
    const raw = Array.isArray(product?.images) && product.images.length > 0
      ? product.images
      : product?.thumbnail
        ? [product.thumbnail]
        : [];
    return raw.length > 0 ? raw.map(resolveImageUrl) : [resolveImageUrl(null)];
  }, [product]);

  useEffect(() => {
    if (activeImageIdx >= images.length) {
      setActiveImageIdx(0);
    }
  }, [images.length, activeImageIdx]);

  const watched = user && product ? isWatching(product.id) : Boolean(product?.isWatching);

  const handleToggleWatch = async () => {
    if (!product || watchPending) return;
    setWatchPending(true);
    try {
      const result = await toggleWatchlist(product.id);
      if (result?.ok) {
        setDetail((prev) =>
          prev?.product
            ? {
                ...prev,
                product: {
                  ...prev.product,
                  isWatching: result.isWatching,
                  watchers: Math.max(
                    0,
                    Number(prev.product.watchers || 0) + (result.isWatching ? 1 : -1)
                  ),
                },
              }
            : prev
        );
      }
    } finally {
      setWatchPending(false);
    }
  };

  const parsedManualBid = parseCurrencyInput(bidAmountInput);
  const parsedAutoMax = parseCurrencyInput(autoMaxInput);
  const bidStep = Number(bidContext?.bidStep || product?.bidStep || 100000);
  const minBid = Number(bidContext?.nextMinimumBid || product?.startPrice || 0);

  const handleQuickStep = (steps) => {
    const base =
      Number.isFinite(parsedManualBid) && parsedManualBid >= minBid
        ? parsedManualBid
        : minBid;
    const target =
      steps === 0 ? minBid : base + steps * bidStep;
    setBidAmountInput(String(target));
  };

  const handleOpenManualBidConfirm = (event) => {
    event.preventDefault();
    if (!Number.isFinite(parsedManualBid) || parsedManualBid <= 0) {
      toast.error('Vui lòng nhập mức giá đặt hợp lệ.');
      return;
    }
    if (parsedManualBid < minBid) {
      toast.error(`Mức giá tối thiểu hiện tại là ${formatCurrency(minBid)}.`);
      return;
    }
    setBidConfirmOpen(true);
  };

  const handleConfirmManualBid = async () => {
    if (!product || submittingBid) return;
    setSubmittingBid(true);
    try {
      const res = await api.post(`/api/products/${product.id}/bids`, {
        amount: parsedManualBid,
      });
      setBidConfirmOpen(false);
      if (res?.autoExtended) {
        toast.success('Đã đặt giá thành công! Phiên đấu giá vừa được tự động gia hạn thêm.');
      } else {
        toast.success(res?.message || 'Đã đặt giá thành công.');
      }
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể đặt giá. Vui lòng thử lại.');
    } finally {
      setSubmittingBid(false);
    }
  };

  const handleOpenAutoBidConfirm = (event) => {
    event.preventDefault();
    if (!Number.isFinite(parsedAutoMax) || parsedAutoMax <= 0) {
      toast.error('Vui lòng nhập mức giá trần hợp lệ.');
      return;
    }
    if (parsedAutoMax < minBid) {
      toast.error(`Giá tối đa phải ít nhất ${formatCurrency(minBid)}.`);
      return;
    }
    setAutoBidConfirmOpen(true);
  };

  const handleConfirmAutoBid = async () => {
    if (!product || submittingAutoBid) return;
    setSubmittingAutoBid(true);
    try {
      const res = await api.post(`/api/products/${product.id}/auto-bid`, {
        maxPrice: parsedAutoMax,
      });
      setAutoBidConfirmOpen(false);
      toast.success(res?.message || 'Đã thiết lập đấu giá tự động.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể thiết lập đấu giá tự động.');
    } finally {
      setSubmittingAutoBid(false);
    }
  };

  const handleConfirmCancelAutoBid = async () => {
    if (!product || submittingAutoBid) return;
    setSubmittingAutoBid(true);
    try {
      const res = await api.delete(`/api/products/${product.id}/auto-bid`);
      setCancelAutoBidOpen(false);
      toast.success(res?.message || 'Đã hủy đấu giá tự động.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể hủy đấu giá tự động.');
    } finally {
      setSubmittingAutoBid(false);
    }
  };

  const handleConfirmBuyNow = async () => {
    if (!product || submittingBuyNow) return;
    setSubmittingBuyNow(true);
    try {
      const res = await api.post(`/api/products/${product.id}/buy-now`);
      setBuyNowConfirmOpen(false);
      toast.success(res?.message || 'Đã mua ngay thành công.');
      if (res?.orderId) {
        navigate(`/orders/${res.orderId}`);
      } else {
        navigate(`/orders/product/${product.id}`);
      }
    } catch (err) {
      toast.error(err?.message || 'Không thể thực hiện mua ngay.');
    } finally {
      setSubmittingBuyNow(false);
    }
  };

  const handleRequestApproval = async (event) => {
    event.preventDefault();
    if (!product || submittingApproval) return;
    setSubmittingApproval(true);
    try {
      const res = await api.post(`/api/products/${product.id}/bid-requests`, {
        message: approvalMessage.trim(),
      });
      setApprovalMessage('');
      toast.success(res?.message || 'Đã gửi yêu cầu tham gia đấu giá tới người bán.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi yêu cầu tham gia đấu giá.');
    } finally {
      setSubmittingApproval(false);
    }
  };

  const handleAppendDescription = async () => {
    if (!product || submittingAppend) return;
    const plain = appendContent.replace(/<[^>]*>/g, '').trim();
    if (plain.length < 10) {
      toast.error('Nội dung bổ sung mô tả cần tối thiểu 10 ký tự.');
      return;
    }
    setSubmittingAppend(true);
    try {
      const res = await api.post(`/api/seller/products/${product.id}/descriptions`, {
        content: appendContent,
      });
      setAppendContent('');
      setAppendModalOpen(false);
      toast.success(res?.message || 'Đã bổ sung mô tả sản phẩm.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể bổ sung mô tả.');
    } finally {
      setSubmittingAppend(false);
    }
  };

  const handleConfirmRejectBidder = async () => {
    if (!product || !rejectTarget || submittingReject) return;
    setSubmittingReject(true);
    try {
      const res = await api.post(`/api/products/${product.id}/reject-bidder`, {
        bidderId: rejectTarget.bidderId,
        reason: rejectReason.trim(),
      });
      setRejectTarget(null);
      setRejectReason('');
      toast.success(res?.message || 'Đã từ chối người đấu giá.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể từ chối người đấu giá.');
    } finally {
      setSubmittingReject(false);
    }
  };

  const handleUnrejectBidder = async (bidderId) => {
    if (!product || unrejectingId) return;
    setUnrejectingId(bidderId);
    try {
      const res = await api.post(`/api/products/${product.id}/unreject-bidder`, {
        bidderId,
      });
      toast.success(res?.message || 'Đã hoàn tác từ chối người mua.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể hoàn tác từ chối.');
    } finally {
      setUnrejectingId(null);
    }
  };

  const handleAskQuestion = async (event) => {
    event.preventDefault();
    if (!product || submittingQuestion) return;
    const text = questionInput.trim();
    if (!text) {
      toast.error('Vui lòng nhập nội dung câu hỏi.');
      return;
    }
    setSubmittingQuestion(true);
    try {
      const res = await api.post(`/api/products/${product.id}/questions`, {
        question: text,
      });
      setQuestionInput('');
      toast.success(res?.message || 'Đã gửi câu hỏi tới người bán.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi câu hỏi.');
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleAnswerQuestion = async (event, questionId) => {
    event.preventDefault();
    if (!product || submittingAnswerId) return;
    const answerText = String(answerDrafts[questionId] || '').trim();
    if (!answerText) {
      toast.error('Vui lòng nhập nội dung câu trả lời.');
      return;
    }
    setSubmittingAnswerId(questionId);
    try {
      const res = await api.post(
        `/api/products/${product.id}/questions/${questionId}/answers`,
        { answer: answerText }
      );
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
      toast.success(res?.message || 'Đã gửi câu trả lời.');
      await loadProduct({ silent: true });
    } catch (err) {
      toast.error(err?.message || 'Không thể gửi câu trả lời.');
    } finally {
      setSubmittingAnswerId(null);
    }
  };

  if (loading) {
    return <Spinner fullPage label="Đang tải thông tin phiên đấu giá..." />;
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <EmptyState
          icon={AlertCircle}
          title="Không tìm thấy phiên đấu giá"
          description={error || 'Sản phẩm có thể đã bị gỡ hoặc đường dẫn không còn hợp lệ.'}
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

  const sellerRating = formatRating(product.seller?.ratingPlus, product.seller?.ratingMinus);
  const highestBidder = product.highestBidder;
  const highestBidderRating = highestBidder
    ? formatRating(highestBidder.ratingPlus, highestBidder.ratingMinus)
    : null;
  const isCurrentUserLeader =
    Boolean(user?.id) &&
    Boolean(highestBidder?.id) &&
    String(highestBidder.id) === String(user.id);

  const hasOrderAccess =
    auctionClosed &&
    (isWinner || isSellerOfProduct) &&
    Boolean(orderId || product.highestBidder?.id);
  const orderLink = orderId ? `/orders/${orderId}` : `/orders/product/${product.id}`;

  const bidsList = Array.isArray(product.bids) ? product.bids : [];
  const questionsList = Array.isArray(product.questions) ? product.questions : [];
  const appendedDescriptions = Array.isArray(product.appendedDescriptions)
    ? product.appendedDescriptions
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav aria-label="Đường dẫn" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
        <Link to="/" className="hover:text-[#1D4ED8]">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <Link to="/products" className="hover:text-[#1D4ED8]">
          Sàn đấu giá
        </Link>
        {Array.isArray(product.categoryPath) &&
          product.categoryPath.map((cat) => (
            <span key={cat.id} className="inline-flex items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <Link to={`/products/category/${cat.id}`} className="hover:text-[#1D4ED8]">
                {cat.name}
              </Link>
            </span>
          ))}
      </nav>

      {/* Post-Auction Banner */}
      {auctionClosed && (
        <div
          className={`mb-6 flex flex-col gap-3 rounded-lg border px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
            hasOrderAccess
              ? 'border-emerald-200 bg-emerald-50/80 text-[#12161F]'
              : 'border-slate-300 bg-slate-100 text-[#12161F]'
          }`}
        >
          <div className="flex items-start gap-3">
            {hasOrderAccess ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" aria-hidden="true" />
            ) : (
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#475569]" aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-bold text-[#12161F]">
                {hasOrderAccess
                  ? isWinner
                    ? 'Chúc mừng bạn đã thắng phiên đấu giá này'
                    : 'Phiên đấu giá đã kết thúc và có người thắng cuộc'
                  : 'Sản phẩm đã kết thúc'}
              </p>
              <p className="mt-0.5 text-sm text-[#475569] tabular-nums">
                {hasOrderAccess
                  ? `Giá chốt: ${formatCurrency(product.currentPrice)} · Tiến hành thanh toán, giao nhận và đánh giá đơn hàng.`
                  : `${auctionClosedReason || 'Phiên đấu giá đã đóng.'} Giá cuối: ${formatCurrency(
                      product.currentPrice
                    )} · Đóng phiên lúc ${formatDate(product.endDate)}.`}
              </p>
            </div>
          </div>

          {hasOrderAccess && (
            <Link
              to={orderLink}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
            >
              Chuyển tới Hoàn tất đơn hàng
            </Link>
          )}
        </div>
      )}

      {/* Top Split Layout: Gallery (Left 7) + Sticky Bidding Desk (Right 5) */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Interactive High-Res Gallery */}
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
              <img
                src={images[activeImageIdx]}
                alt={`${product.title} - ảnh ${activeImageIdx + 1}`}
                className="h-full w-full object-contain bg-slate-50"
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length)
                    }
                    aria-label="Ảnh trước"
                    className="absolute left-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md border border-slate-200 bg-white/95 text-[#12161F] shadow-sm transition-colors hover:border-slate-400"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveImageIdx((prev) => (prev + 1) % images.length)
                    }
                    aria-label="Ảnh tiếp theo"
                    className="absolute right-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md border border-slate-200 bg-white/95 text-[#12161F] shadow-sm transition-colors hover:border-slate-400"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              <span className="pointer-events-none absolute bottom-3 right-3 rounded bg-[#12161F]/80 px-2.5 py-1 text-xs font-medium text-white tabular-nums">
                {activeImageIdx + 1} / {images.length}
              </span>

              {product.isNew && (
                <span className="pointer-events-none absolute left-3 top-3 rounded bg-[#B45309] px-2.5 py-1 text-xs font-medium text-white">
                  Mới đăng
                </span>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto border-t border-slate-200 bg-[#F8F9FA] p-3">
                {images.map((src, idx) => {
                  const isActive = idx === activeImageIdx;
                  return (
                    <button
                      key={`${src}-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      aria-label={`Xem ảnh ${idx + 1}`}
                      aria-current={isActive ? 'true' : undefined}
                      className={`relative h-16 w-20 shrink-0 overflow-hidden rounded-md border-2 bg-white transition-colors ${
                        isActive
                          ? 'border-[#1D4ED8]'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={src}
                        alt={`Ảnh thu nhỏ ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Seller & Current Leader Cards below Gallery on desktop */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Seller Mini-Card */}
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#64748B]">Người bán</span>
                {Array.isArray(product.seller?.badges) && product.seller.badges.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {product.seller.badges.map((badge) => (
                      <span
                        key={badge}
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#15803D]"
                      >
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                {product.seller?.id ? (
                  <Link
                    to={`/users/${product.seller.id}/ratings`}
                    className="truncate text-sm font-bold text-[#12161F] transition-colors hover:text-[#1D4ED8]"
                  >
                    {product.seller.name}
                  </Link>
                ) : (
                  <span className="text-sm font-bold text-[#12161F]">
                    {product.seller?.name || 'Người bán'}
                  </span>
                )}
              </div>

              <p className="mt-1 text-xs text-[#475569] tabular-nums">
                Uy tín:{' '}
                <strong className="font-semibold text-[#12161F]">
                  {sellerRating.label}
                </strong>
              </p>
              {product.seller?.id && (
                <Link
                  to={`/users/${product.seller.id}/ratings`}
                  className="mt-2 inline-block text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                >
                  Xem lịch sử đánh giá
                </Link>
              )}
            </div>

            {/* Highest Bidder Mini-Card */}
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#64748B]">
                  {auctionClosed ? 'Người thắng đấu giá' : 'Người đặt giá cao nhất'}
                </span>
                {isCurrentUserLeader && (
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                    Bạn đang dẫn đầu
                  </span>
                )}
              </div>

              {highestBidder ? (
                <>
                  <div className="mt-2 flex items-center gap-2">
                    <User className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                    <span className="truncate text-sm font-bold text-[#12161F]">
                      {isCurrentUserLeader
                        ? `${highestBidder.name} (Bạn)`
                        : highestBidder.maskedName || highestBidder.name}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569] tabular-nums">
                    Đánh giá:{' '}
                    <strong className="font-semibold text-[#12161F]">
                      {highestBidderRating?.label}
                    </strong>
                  </p>
                  {highestBidder.id && (
                    <Link
                      to={`/users/${highestBidder.id}/ratings`}
                      className="mt-2 inline-block text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
                    >
                      Xem điểm uy tín
                    </Link>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-[#64748B]">
                  Chưa có lượt đặt giá nào. Hãy là người mở giá đầu tiên.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Sticky Bidding Desk */}
        <aside className="lg:col-span-5">
          <div className="sticky top-22 rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            {/* Title + Watchlist */}
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-xl font-bold leading-snug text-[#12161F] sm:text-2xl">
                {product.title}
              </h1>
              <button
                type="button"
                onClick={handleToggleWatch}
                disabled={watchPending}
                aria-pressed={watched}
                title={watched ? 'Bỏ khỏi yêu thích' : 'Lưu yêu thích'}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                  watched
                    ? 'border-red-200 bg-red-50 text-[#B91C1C]'
                    : 'border-slate-200 bg-white text-[#475569] hover:border-slate-400 hover:text-[#12161F]'
                }`}
              >
                <Heart className={`h-4 w-4 ${watched ? 'fill-current' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">
                  {watched ? 'Đã lưu' : 'Lưu yêu thích'}
                </span>
              </button>
            </div>

            {product.summary && (
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">{product.summary}</p>
            )}

            {/* Price Readout */}
            <div className="mt-5 rounded-lg border border-slate-200 bg-[#F8F9FA] p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B]">
                  {auctionClosed ? 'Giá kết thúc' : 'Giá hiện tại'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] tabular-nums">
                  <Gavel className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {Number(product.bidCount || 0)} lượt ra giá
                </span>
              </div>

              <p className="mt-1 text-3xl font-bold tracking-tight text-[#12161F] tabular-nums">
                {formatCurrency(product.currentPrice ?? product.startPrice)}
              </p>

              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs">
                <div>
                  <dt className="text-[#64748B]">Bước giá tối thiểu</dt>
                  <dd className="mt-0.5 font-semibold text-[#12161F] tabular-nums">
                    {formatCurrency(bidStep)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Giá khởi điểm</dt>
                  <dd className="mt-0.5 font-semibold text-[#12161F] tabular-nums">
                    {formatCurrency(product.startPrice)}
                  </dd>
                </div>
                {product.buyNowPrice && (
                  <div className="col-span-2 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                    <dt className="text-[#64748B]">Giá mua ngay</dt>
                    <dd className="font-bold text-[#1D4ED8] tabular-nums">
                      {formatCurrency(product.buyNowPrice)}
                    </dd>
                  </div>
                )}
              </dl>

              {product.autoExtend && (
                <div className="mt-3 flex items-center gap-1.5 border-t border-slate-200/80 pt-2.5 text-xs text-[#475569]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
                  <span>Tự động gia hạn nếu có lượt ra giá sát giờ kết thúc</span>
                </div>
              )}
            </div>

            {/* Countdown Timer */}
            <div className="mt-4">
              <CountdownTimer
                endDate={product.endDate}
                variant="panel"
                onExpire={() => {
                  if (!auctionClosed) {
                    loadProduct({ silent: true });
                  }
                }}
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] tabular-nums">
                <span>Đăng lúc: {formatDate(product.startDate)}</span>
                <span>Lượt theo dõi: {Number(product.watchers || 0)}</span>
              </div>
            </div>

            {/* Bidding Controls */}
            {!auctionClosed && (
              <div className="mt-5 border-t border-slate-200 pt-5">
                {!user ? (
                  <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] p-4">
                    <p className="text-sm text-[#475569]">
                      Đăng nhập tài khoản để tham gia đặt giá hoặc thiết lập đấu giá tự động.
                    </p>
                    <Link
                      to={`/login?returnUrl=${encodeURIComponent(`/products/${product.id}`)}`}
                      className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                    >
                      Đăng nhập để đặt giá
                    </Link>
                  </div>
                ) : isSellerOfProduct ? (
                  <div className="rounded-lg border border-slate-200 bg-[#F8F9FA] px-4 py-3.5 text-sm text-[#475569]">
                    Bạn là người đăng bán sản phẩm này. Bạn có thể bổ sung mô tả, trả lời câu hỏi hoặc quản lý người tham gia bên dưới.
                  </div>
                ) : bidContext?.isRejected ? (
                  <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-[#B91C1C]">
                    <Ban className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Người bán đã từ chối quyền tham gia đấu giá của bạn cho sản phẩm này.
                    </span>
                  </div>
                ) : bidContext?.needsApproval && !bidContext?.canBid ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
                    <p className="text-sm font-semibold text-[#12161F]">
                      Cần người bán chấp thuận trước khi đặt giá
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                      {bidContext.reason ||
                        'Tài khoản của bạn chưa có điểm đánh giá. Hãy gửi lời nhắn để người bán xét duyệt quyền đấu giá.'}
                    </p>

                    {bidContext.approvalStatus === 'pending' ? (
                      <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#B45309]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đang chờ người bán xét duyệt yêu cầu</span>
                      </div>
                    ) : bidContext.canRequestApproval ? (
                      <form onSubmit={handleRequestApproval} className="mt-3 space-y-2.5">
                        <textarea
                          rows={2}
                          value={approvalMessage}
                          onChange={(e) => setApprovalMessage(e.target.value)}
                          placeholder="Giới thiệu ngắn hoặc cam kết thanh toán gửi tới người bán..."
                          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={submittingApproval}
                          className="inline-flex h-9 w-full items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                        >
                          {submittingApproval
                            ? 'Đang gửi yêu cầu...'
                            : 'Gửi yêu cầu tham gia đấu giá'}
                        </button>
                      </form>
                    ) : null}
                  </div>
                ) : !bidContext?.canBid ? (
                  <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 text-sm text-[#B91C1C]">
                    <p className="font-semibold">Chưa đủ điều kiện tham gia đấu giá</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#7F1D1D]">
                      {bidContext?.reason ||
                        'Tài khoản cần có tỷ lệ đánh giá tích cực tối thiểu 80% để đặt giá.'}
                    </p>
                    {bidContext?.ratingTotal > 0 && (
                      <p className="mt-2 text-xs font-medium text-[#7F1D1D] tabular-nums">
                        Điểm hiện tại của bạn: {bidContext.ratingPercent}% (+
                        {bidContext.ratingPlus} / -{bidContext.ratingMinus})
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    {/* 2-Tab Switcher: Manual vs Auto Bid */}
                    <div
                      role="tablist"
                      aria-label="Phương thức đặt giá"
                      className="grid grid-cols-2 rounded-md border border-slate-200 bg-[#F8F9FA] p-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bidTab === 'manual'}
                        onClick={() => setBidTab('manual')}
                        className={`inline-flex h-8 items-center justify-center gap-1.5 rounded text-xs font-semibold transition-colors ${
                          bidTab === 'manual'
                            ? 'bg-white text-[#12161F] shadow-xs'
                            : 'text-[#64748B] hover:text-[#12161F]'
                        }`}
                      >
                        <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đặt giá ngay</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={bidTab === 'auto'}
                        onClick={() => setBidTab('auto')}
                        className={`inline-flex h-8 items-center justify-center gap-1.5 rounded text-xs font-semibold transition-colors ${
                          bidTab === 'auto'
                            ? 'bg-white text-[#12161F] shadow-xs'
                            : 'text-[#64748B] hover:text-[#12161F]'
                        }`}
                      >
                        <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đấu giá tự động</span>
                      </button>
                    </div>

                    {bidTab === 'manual' ? (
                      <form onSubmit={handleOpenManualBidConfirm} className="mt-4 space-y-3">
                        <div>
                          <div className="flex items-center justify-between text-xs">
                            <label
                              htmlFor="manual-bid-input"
                              className="font-medium text-[#12161F]"
                            >
                              Mức giá đặt (VND)
                            </label>
                            <span className="text-[#64748B] tabular-nums">
                              Tối thiểu {formatCurrency(minBid)}
                            </span>
                          </div>
                          <input
                            id="manual-bid-input"
                            type="number"
                            min={minBid}
                            step={bidStep}
                            value={bidAmountInput}
                            onChange={(e) => setBidAmountInput(e.target.value)}
                            className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 text-base font-bold text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                          />
                          {Number.isFinite(parsedManualBid) && parsedManualBid > 0 && (
                            <p className="mt-1 text-xs text-[#475569] tabular-nums">
                              Giá xác nhận: <strong>{formatCurrency(parsedManualBid)}</strong>
                            </p>
                          )}
                        </div>

                        {/* Quick Increment Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickStep(0)}
                            className="rounded-md border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#12161F] tabular-nums transition-colors hover:border-slate-400"
                          >
                            Giá tối thiểu
                          </button>
                          {[1, 2, 5].map((mult) => (
                            <button
                              key={mult}
                              type="button"
                              onClick={() => handleQuickStep(mult)}
                              className="rounded-md border border-slate-200 bg-[#F8F9FA] px-2.5 py-1 text-xs font-medium text-[#12161F] tabular-nums transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                            >
                              +{mult} bước
                            </button>
                          ))}
                        </div>

                        <button
                          type="submit"
                          disabled={submittingBid}
                          className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                        >
                          Đặt giá
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleOpenAutoBidConfirm} className="mt-4 space-y-3">
                        {autoBid && (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs">
                            <div>
                              <p className="font-semibold text-[#1D4ED8]">
                                Đấu giá tự động đang bật
                              </p>
                              <p className="mt-0.5 text-[#334155] tabular-nums">
                                Giá trần hiện tại:{' '}
                                <strong>{formatCurrency(autoBid.maxPrice)}</strong>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCancelAutoBidOpen(true)}
                              className="shrink-0 rounded border border-red-200 bg-white px-2.5 py-1 font-medium text-[#B91C1C] transition-colors hover:bg-red-50"
                            >
                              Hủy tự động
                            </button>
                          </div>
                        )}

                        <div>
                          <div className="flex items-center justify-between text-xs">
                            <label
                              htmlFor="auto-bid-input"
                              className="font-medium text-[#12161F]"
                            >
                              Mức giá tối đa bạn sẵn sàng trả (VND)
                            </label>
                          </div>
                          <input
                            id="auto-bid-input"
                            type="number"
                            min={minBid}
                            step={bidStep}
                            value={autoMaxInput}
                            onChange={(e) => setAutoMaxInput(e.target.value)}
                            className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-3.5 text-base font-bold text-[#12161F] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                          />
                          {Number.isFinite(parsedAutoMax) && parsedAutoMax > 0 && (
                            <p className="mt-1 text-xs text-[#475569] tabular-nums">
                              Trần tự động: <strong>{formatCurrency(parsedAutoMax)}</strong>
                            </p>
                          )}
                        </div>

                        <p className="text-xs leading-relaxed text-[#64748B]">
                          Hệ thống tự động nâng giá theo từng bước nhỏ nhất để giữ vị trí dẫn đầu cho tới khi chạm mức giá tối đa của bạn. Mức trần này được giữ bí mật.
                        </p>

                        <button
                          type="submit"
                          disabled={submittingAutoBid}
                          className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                        >
                          {autoBid ? 'Cập nhật đấu giá tự động' : 'Kích hoạt đấu giá tự động'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Buy Now Block */}
                {buyNowContext?.canBuyNow && (
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <button
                      type="button"
                      onClick={() => setBuyNowConfirmOpen(true)}
                      disabled={submittingBuyNow}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[#1D4ED8] bg-blue-50/60 px-4 text-sm font-semibold text-[#1D4ED8] tabular-nums transition-colors hover:bg-blue-50 disabled:opacity-60"
                    >
                      <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                      <span>Mua ngay với giá {formatCurrency(buyNowContext.price)}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Lower Structured Content */}
      <section className="mt-10 rounded-lg border border-slate-200 bg-white">
        <div
          role="tablist"
          aria-label="Thông tin chi tiết sản phẩm"
          className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-[#F8F9FA] px-4 pt-3 sm:px-6"
        >
          {[
            { id: 'description', label: 'Mô tả sản phẩm', count: appendedDescriptions.length || null },
            { id: 'bids', label: 'Lịch sử ra giá', count: bidsList.length },
            { id: 'qa', label: 'Hỏi & Đáp', count: questionsList.length },
          ].map((tab) => {
            const active = activeSectionTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveSectionTab(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'border-[#1D4ED8] text-[#1D4ED8]'
                    : 'border-transparent text-[#475569] hover:text-[#12161F]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-xs font-semibold text-[#12161F] tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-5 sm:p-6">
          {/* Tab 1: Mô tả sản phẩm & Bổ sung mô tả */}
          {activeSectionTab === 'description' && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[#12161F]">Chi tiết sản phẩm</h2>
                {isSellerOfProduct && !auctionClosed && (
                  <button
                    type="button"
                    onClick={() => setAppendModalOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-sm font-medium text-[#12161F] transition-colors hover:border-slate-400 hover:bg-slate-50"
                  >
                    <FilePlus2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Bổ sung mô tả</span>
                  </button>
                )}
              </div>

              {product.description ? (
                <div
                  className="prose-lot mt-4 max-w-3xl"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(product.description) }}
                />
              ) : (
                <p className="mt-4 text-sm text-[#64748B]">
                  Người bán chưa cung cấp mô tả chi tiết cho sản phẩm này.
                </p>
              )}

              {/* Appended Descriptions Timeline */}
              {appendedDescriptions.length > 0 && (
                <div className="mt-8 border-t border-slate-200 pt-6">
                  <h3 className="text-base font-bold text-[#12161F]">
                    Lịch sử bổ sung mô tả
                  </h3>
                  <div className="mt-4 space-y-4 border-l-2 border-slate-200 pl-4">
                    {appendedDescriptions.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-md border border-slate-200 bg-[#F8F9FA] p-4"
                      >
                        <span className="inline-flex items-center rounded border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#12161F] tabular-nums">
                          {formatDate(entry.createdAt)}
                        </span>
                        <div
                          className="prose-lot mt-3 max-w-3xl"
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(entry.content) }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Lịch sử ra giá */}
          {activeSectionTab === 'bids' && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#12161F]">Lịch sử ra giá</h2>
                <span className="text-xs text-[#64748B] tabular-nums">
                  Tổng cộng {bidsList.length} lượt đặt giá
                </span>
              </div>

              {bidsList.length === 0 ? (
                <div className="mt-5">
                  <EmptyState
                    icon={Gavel}
                    title="Chưa có lượt đặt giá nào"
                    description="Khi có người tham gia trả giá, toàn bộ lịch sử thời gian và mức giá sẽ hiển thị minh bạch tại đây."
                  />
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-[#F8F9FA] text-xs font-semibold text-[#475569]">
                      <tr>
                        <th className="px-4 py-3">Thời điểm</th>
                        <th className="px-4 py-3">Người ra giá</th>
                        <th className="px-4 py-3 text-right">Mức giá</th>
                        <th className="px-4 py-3">Loại</th>
                        {isSellerOfProduct && !auctionClosed && (
                          <th className="px-4 py-3 text-right">Quản lý</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {bidsList.map((bid) => (
                        <tr
                          key={bid.id}
                          className={bid.isRejected ? 'bg-red-50/40 text-[#64748B]' : ''}
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-[#475569] tabular-nums">
                            {formatDate(bid.time)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-medium ${
                                  bid.isRejected
                                    ? 'line-through text-[#64748B]'
                                    : 'text-[#12161F]'
                                }`}
                              >
                                {bid.userName}
                              </span>
                              {bid.isSelf && (
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                                  Bạn
                                </span>
                              )}
                              {bid.isRejected && (
                                <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                                  Đã từ chối
                                </span>
                              )}
                              {bid.ratingPercent !== null && (
                                <span className="text-xs text-[#64748B] tabular-nums">
                                  ({bid.ratingPercent}%)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-[#12161F] tabular-nums">
                            {formatCurrency(bid.amount)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${
                                bid.isAuto
                                  ? 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
                                  : 'border-slate-200 bg-[#F8F9FA] text-[#475569]'
                              }`}
                            >
                              {bid.isAuto ? 'Tự động' : 'Thủ công'}
                            </span>
                          </td>
                          {isSellerOfProduct && !auctionClosed && (
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              {bid.isRejected ? (
                                <button
                                  type="button"
                                  disabled={unrejectingId === bid.bidderId}
                                  onClick={() => handleUnrejectBidder(bid.bidderId)}
                                  className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#12161F] transition-colors hover:bg-slate-50 disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Hoàn tác</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectTarget({
                                      bidderId: bid.bidderId,
                                      userName: bid.userName,
                                    });
                                    setRejectReason('');
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded border border-red-200 bg-white px-2.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-red-50"
                                >
                                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Từ chối</span>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Hỏi & Đáp */}
          {activeSectionTab === 'qa' && (
            <div id="qa">
              <h2 className="text-lg font-bold text-[#12161F]">Hỏi & Đáp với người bán</h2>

              {/* Ask a Question Form (authenticated non-seller) */}
              {user && !isSellerOfProduct ? (
                <form
                  onSubmit={handleAskQuestion}
                  className="mt-4 rounded-lg border border-slate-200 bg-[#F8F9FA] p-4"
                >
                  <label
                    htmlFor="ask-question-input"
                    className="block text-sm font-semibold text-[#12161F]"
                  >
                    Đặt câu hỏi cho người bán
                  </label>
                  <textarea
                    id="ask-question-input"
                    rows={3}
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Hỏi về tình trạng sản phẩm, phụ kiện đi kèm, phương thức giao hàng..."
                    className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <div className="mt-3 flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingQuestion}
                      className="inline-flex h-9 items-center justify-center rounded-md bg-[#12161F] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] disabled:opacity-60"
                    >
                      {submittingQuestion ? 'Đang gửi...' : 'Gửi câu hỏi'}
                    </button>
                  </div>
                </form>
              ) : !user ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-[#F8F9FA] px-4 py-3 text-sm text-[#475569]">
                  <span>Đăng nhập để gửi câu hỏi trực tiếp tới người bán.</span>
                  <Link
                    to={`/login?returnUrl=${encodeURIComponent(`/products/${product.id}`)}`}
                    className="font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                  >
                    Đăng nhập
                  </Link>
                </div>
              ) : null}

              {/* Question List */}
              {questionsList.length === 0 ? (
                <div className="mt-5">
                  <EmptyState
                    icon={HelpCircle}
                    title="Chưa có câu hỏi nào"
                    description="Mọi câu hỏi về sản phẩm và phản hồi công khai từ người bán sẽ hiển thị tại đây."
                  />
                </div>
              ) : (
                <div className="mt-6 space-y-4">
                  {questionsList.map((q) => (
                    <article
                      key={q.id}
                      className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                        <span className="font-semibold text-[#12161F]">{q.askedBy}</span>
                        <span className="tabular-nums">{formatDate(q.askedAt)}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#12161F]">
                        {q.question}
                      </p>

                      {Array.isArray(q.answers) && q.answers.length > 0 && (
                        <div className="mt-4 space-y-2.5 border-l-2 border-[#1D4ED8]/30 pl-4">
                          {q.answers.map((ans) => (
                            <div
                              key={ans.id}
                              className="rounded-md border border-slate-200 bg-[#F8F9FA] px-3.5 py-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8]">
                                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                  {ans.answeredBy} (Người bán)
                                </span>
                                <span className="text-[#64748B] tabular-nums">
                                  {formatDate(ans.answeredAt)}
                                </span>
                              </div>
                              <p className="mt-1.5 whitespace-pre-line text-sm text-[#334155]">
                                {ans.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {isSellerOfProduct && (
                        <form
                          onSubmit={(e) => handleAnswerQuestion(e, q.id)}
                          className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row"
                        >
                          <input
                            type="text"
                            value={answerDrafts[q.id] || ''}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            placeholder="Nhập câu trả lời công khai cho người mua..."
                            className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-[#12161F] placeholder:text-[#64748B] focus:border-[#1D4ED8] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={submittingAnswerId === q.id}
                            className="inline-flex h-9 shrink-0 items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                          >
                            {submittingAnswerId === q.id ? 'Đang gửi...' : 'Trả lời'}
                          </button>
                        </form>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Related Products (5 same-category products) */}
      {relatedProducts.length > 0 && (
        <section className="mt-12 border-t border-slate-200 pt-10">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#12161F]">
                Sản phẩm cùng chuyên mục
              </h2>
              <p className="mt-1 text-sm text-[#475569]">
                Các phiên đấu giá khác trong cùng danh mục đang mở trên sàn.
              </p>
            </div>
            {product.categoryId && (
              <Link
                to={`/products/category/${product.categoryId}`}
                className="text-sm font-medium text-[#1D4ED8] hover:text-[#1E40AF]"
              >
                Xem thêm
              </Link>
            )}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {relatedProducts.slice(0, 5).map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {/* Confirm Manual Bid Modal */}
      <ConfirmModal
        open={bidConfirmOpen}
        onClose={() => setBidConfirmOpen(false)}
        onConfirm={handleConfirmManualBid}
        loading={submittingBid}
        title="Xác nhận đặt giá"
        description={`Bạn chắc chắn muốn đặt giá ${formatCurrency(
          parsedManualBid
        )} cho sản phẩm “${product.title}”? Lượt đặt giá đã gửi sẽ có hiệu lực ngay lập tức.`}
        confirmLabel="Xác nhận đặt giá"
      />

      {/* Confirm Auto Bid Modal */}
      <ConfirmModal
        open={autoBidConfirmOpen}
        onClose={() => setAutoBidConfirmOpen(false)}
        onConfirm={handleConfirmAutoBid}
        loading={submittingAutoBid}
        title="Xác nhận đấu giá tự động"
        description={`Hệ thống sẽ tự động ra giá thay bạn theo bước ${formatCurrency(
          bidStep
        )} cho tới mức trần ${formatCurrency(parsedAutoMax)}.`}
        confirmLabel="Lưu đấu giá tự động"
      />

      {/* Confirm Cancel Auto Bid Modal */}
      <ConfirmModal
        open={cancelAutoBidOpen}
        onClose={() => setCancelAutoBidOpen(false)}
        onConfirm={handleConfirmCancelAutoBid}
        loading={submittingAutoBid}
        tone="danger"
        title="Hủy đấu giá tự động"
        description="Hệ thống sẽ ngừng tự động đặt giá thay bạn cho sản phẩm này. Các lượt đặt giá đã ghi nhận trước đó vẫn giữ nguyên."
        confirmLabel="Hủy tự động"
      />

      {/* Confirm Buy Now Modal */}
      <ConfirmModal
        open={buyNowConfirmOpen}
        onClose={() => setBuyNowConfirmOpen(false)}
        onConfirm={handleConfirmBuyNow}
        loading={submittingBuyNow}
        title="Xác nhận Mua ngay"
        description={`Bạn xác nhận chốt mua ngay sản phẩm “${
          product.title
        }” với giá ${formatCurrency(
          buyNowContext?.price
        )}? Phiên đấu giá sẽ kết thúc ngay và chuyển sang bước hoàn tất đơn hàng.`}
        confirmLabel="Mua ngay"
      />

      {/* Seller Append Description Modal */}
      <Modal
        open={appendModalOpen}
        onClose={submittingAppend ? undefined : () => setAppendModalOpen(false)}
        title="Bổ sung mô tả sản phẩm"
        subtitle="Nội dung bổ sung sẽ được lưu kèm mốc thời gian và gửi thông báo tới người theo dõi."
        maxWidth="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAppendModalOpen(false)}
              disabled={submittingAppend}
              className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleAppendDescription}
              disabled={submittingAppend}
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#1D4ED8] px-4 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {submittingAppend ? 'Đang lưu...' : 'Lưu bổ sung'}
            </button>
          </>
        }
      >
        <QuillEditor
          value={appendContent}
          onChange={setAppendContent}
          placeholder="Nhập thông tin bổ sung (tình trạng mới cập nhật, phụ kiện, chính sách giao nhận)..."
          minHeight={200}
        />
      </Modal>

      {/* Seller Reject Bidder Confirm Modal */}
      <ConfirmModal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleConfirmRejectBidder}
        loading={submittingReject}
        tone="danger"
        title="Từ chối người đấu giá"
        description={
          rejectTarget
            ? `Từ chối quyền tham gia của “${rejectTarget.userName}” cho sản phẩm này? Nếu họ đang dẫn đầu, vị trí sẽ tự động chuyển cho người đặt giá cao thứ nhì.`
            : ''
        }
        confirmLabel="Từ chối người mua"
      >
        <label className="block text-xs font-medium text-[#475569]">
          Lý do từ chối (tùy chọn)
          <textarea
            rows={2}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Nhập lý do gửi tới người mua..."
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-[#12161F] focus:border-[#1D4ED8] focus:outline-none"
          />
        </label>
      </ConfirmModal>
    </div>
  );
}

export default ProductDetailPage;
