import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { computeTimeLeft, formatDate } from '../lib/format';

export function CountdownTimer({
  endDate,
  variant = 'inline',
  showExactWhenFar = true,
  className = '',
  onExpire,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredNotifiedRef = useRef(false);

  const time = computeTimeLeft(endDate, nowMs);

  useEffect(() => {
    expiredNotifiedRef.current = false;
    setNowMs(Date.now());
  }, [endDate]);

  useEffect(() => {
    if (time.expired) {
      if (!expiredNotifiedRef.current && typeof onExpire === 'function') {
        expiredNotifiedRef.current = true;
        onExpire();
      }
      return undefined;
    }

    const shouldTickEverySecond = time.withinThreeDays || variant === 'panel';
    const intervalMs = shouldTickEverySecond ? 1000 : 30000;

    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    return () => clearInterval(timer);
  }, [time.expired, time.withinThreeDays, variant, onExpire]);

  const displayText = time.expired
    ? 'Đã kết thúc'
    : !time.withinThreeDays && showExactWhenFar
      ? formatDate(endDate, 'DD/MM/YYYY HH:mm')
      : time.relativeText;

  if (variant === 'panel') {
    if (time.expired) {
      return (
        <div
          className={`rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-[#475569] ${className}`}
        >
          <div className="flex items-center gap-2 font-semibold text-[#12161F]">
            <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>Phiên đấu giá đã kết thúc</span>
          </div>
          {endDate && (
            <p className="mt-1 text-xs text-[#64748B] tabular-nums">
              Đóng phiên lúc {formatDate(endDate, 'DD/MM/YYYY HH:mm')}
            </p>
          )}
        </div>
      );
    }

    const cells = [
      { label: 'Ngày', value: String(time.days).padStart(2, '0') },
      { label: 'Giờ', value: String(time.hours).padStart(2, '0') },
      { label: 'Phút', value: String(time.minutes).padStart(2, '0') },
      { label: 'Giây', value: String(time.seconds).padStart(2, '0') },
    ];

    return (
      <div
        className={`rounded-lg border px-4 py-3.5 ${
          time.urgent ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-[#F8F9FA]'
        } ${className}`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              time.urgent ? 'text-[#B45309]' : 'text-[#475569]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {time.urgent ? 'Sắp kết thúc' : 'Thời gian còn lại'}
          </span>
          {endDate && (
            <span className="text-[#64748B] tabular-nums">
              Kết thúc {formatDate(endDate, 'DD/MM/YYYY HH:mm')}
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {cells.map((cell) => (
            <div
              key={cell.label}
              className={`rounded-md border px-2 py-2 text-center ${
                time.urgent ? 'border-amber-200 bg-white' : 'border-slate-200 bg-white'
              }`}
            >
              <div
                className={`text-lg font-bold leading-none tabular-nums ${
                  time.urgent ? 'text-[#B45309]' : 'text-[#12161F]'
                }`}
              >
                {cell.value}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">{cell.label}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'badge') {
    const toneClass = time.expired
      ? 'border-slate-200 bg-slate-100 text-[#64748B]'
      : time.urgent
        ? 'border-amber-200 bg-amber-50 text-[#B45309]'
        : 'border-slate-200 bg-[#F8F9FA] text-[#12161F]';

    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${toneClass} ${className}`}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{displayText}</span>
      </span>
    );
  }

  // Default: inline
  const inlineTone = time.expired
    ? 'text-[#64748B]'
    : time.urgent
      ? 'font-semibold text-[#B45309]'
      : 'text-[#475569]';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs tabular-nums ${inlineTone} ${className}`}>
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{displayText}</span>
    </span>
  );
}

export default CountdownTimer;
