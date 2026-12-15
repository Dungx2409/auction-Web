import { Loader2 } from 'lucide-react';
import { Modal } from './Modal';

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = 'Xác nhận thao tác',
  description = '',
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  tone = 'primary',
  loading = false,
  children,
}) {
  const confirmButtonClass =
    tone === 'danger'
      ? 'bg-[#B91C1C] text-white hover:bg-[#991B1B] border-transparent'
      : 'bg-[#12161F] text-white hover:bg-[#1E293B] border-transparent';

  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-[#12161F] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${confirmButtonClass}`}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </>
      }
    >
      {description && <p className="text-sm leading-relaxed text-[#475569]">{description}</p>}
      {children && <div className={description ? 'mt-4' : ''}>{children}</div>}
    </Modal>
  );
}

export default ConfirmModal;
