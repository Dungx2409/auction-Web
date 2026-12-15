import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

let recaptchaScriptPromise = null;

function loadRecaptchaScript() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
    return Promise.resolve();
  }
  if (recaptchaScriptPromise) {
    return recaptchaScriptPromise;
  }

  recaptchaScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-atelier-recaptcha="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', (err) => reject(err));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.atelierRecaptcha = 'true';
    script.onload = () => resolve();
    script.onerror = (err) => {
      recaptchaScriptPromise = null;
      reject(err);
    };
    document.head.appendChild(script);
  });

  return recaptchaScriptPromise;
}

export function RecaptchaBox({
  siteKey = '',
  onChange,
  resetTrigger = 0,
  className = '',
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const [devChecked, setDevChecked] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const trimmedKey = typeof siteKey === 'string' ? siteKey.trim() : '';

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Real Google reCAPTCHA v2 flow
  useEffect(() => {
    if (!trimmedKey) return undefined;
    let cancelled = false;

    loadRecaptchaScript()
      .then(() => {
        if (cancelled || !window.grecaptcha) return;
        window.grecaptcha.ready(() => {
          if (cancelled || !containerRef.current) return;
          containerRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          containerRef.current.appendChild(mountNode);

          widgetIdRef.current = window.grecaptcha.render(mountNode, {
            sitekey: trimmedKey,
            callback: (token) => {
              onChangeRef.current?.(token || '');
            },
            'expired-callback': () => {
              onChangeRef.current?.('');
            },
            'error-callback': () => {
              onChangeRef.current?.('');
            },
          });
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
        }
      });

    return () => {
      cancelled = true;
      widgetIdRef.current = null;
    };
  }, [trimmedKey]);

  // Handle reset trigger
  useEffect(() => {
    if (!resetTrigger) return;
    if (trimmedKey) {
      if (window.grecaptcha && widgetIdRef.current !== null) {
        try {
          window.grecaptcha.reset(widgetIdRef.current);
        } catch {
          // Ignore reset error when widget is unmounted
        }
      }
      onChangeRef.current?.('');
    } else {
      setDevChecked(false);
      onChangeRef.current?.('');
    }
  }, [resetTrigger, trimmedKey]);

  if (trimmedKey) {
    return (
      <div className={className}>
        <div ref={containerRef} className="min-h-[78px]" />
        {loadError && (
          <p className="mt-1.5 text-xs text-[#B91C1C]">
            Không thể tải Google reCAPTCHA. Vui lòng kiểm tra kết nối mạng và tải lại trang.
          </p>
        )}
      </div>
    );
  }

  // Local development fallback when RECAPTCHA_SITE_KEY is empty
  const handleDevToggle = (event) => {
    const checked = event.target.checked;
    setDevChecked(checked);
    onChangeRef.current?.(checked ? 'test-pass' : '');
  };

  return (
    <label
      className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors ${
        devChecked
          ? 'border-[#15803D]/40 bg-emerald-50/50'
          : 'border-slate-300 bg-[#F8F9FA] hover:border-slate-400'
      } ${className}`}
    >
      <span className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={devChecked}
          onChange={handleDevToggle}
          className="h-4 w-4 rounded border-slate-300 accent-[#12161F]"
        />
        <span className="text-sm font-medium text-[#12161F]">
          Tôi không phải là người máy
        </span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-xs text-[#64748B]">
        <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
        <span>Chế độ phát triển</span>
      </span>
    </label>
  );
}

export default RecaptchaBox;
