import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const AUTO_DISMISS_MS = 4500;

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    container: 'border-emerald-200 bg-white text-[#12161F]',
    accentBar: 'bg-[#15803D]',
    iconColor: 'text-[#15803D]',
  },
  error: {
    icon: AlertCircle,
    container: 'border-red-200 bg-white text-[#12161F]',
    accentBar: 'bg-[#B91C1C]',
    iconColor: 'text-[#B91C1C]',
  },
  info: {
    icon: Info,
    container: 'border-slate-200 bg-white text-[#12161F]',
    accentBar: 'bg-[#1D4ED8]',
    iconColor: 'text-[#1D4ED8]',
  },
};

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const timersRef = useRef(new Map());
  const nextIdRef = useRef(1);

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setItems([]);
  }, []);

  const push = useCallback(
    (type, message, options = {}) => {
      if (!message) return null;
      const id = `toast-${nextIdRef.current++}`;
      const duration = options.duration ?? AUTO_DISMISS_MS;
      const title = options.title || null;

      setItems((prev) => [...prev.slice(-4), { id, type, title, message: String(message) }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss]
  );

  const value = useMemo(() => {
    const api = {
      success: (message, options) => push('success', message, options),
      error: (message, options) => push('error', message, options),
      info: (message, options) => push('info', message, options),
      dismiss,
      clear,
    };
    return {
      ...api,
      toast: api,
    };
  }, [push, dismiss, clear]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-5 sm:right-5"
      >
        {items.map((item) => {
          const style = TONE_STYLES[item.type] || TONE_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={item.id}
              role="status"
              className={`animate-toast-in pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-lg border px-4 py-3 shadow-sm ${style.container}`}
            >
              <span className={`absolute inset-y-0 left-0 w-1 ${style.accentBar}`} aria-hidden="true" />
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm leading-snug">
                {item.title && <p className="font-semibold text-[#12161F]">{item.title}</p>}
                <p className="text-[#334155]">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Đóng thông báo"
                className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast phải được sử dụng bên trong ToastProvider.');
  }
  return context;
}

export default ToastContext;
