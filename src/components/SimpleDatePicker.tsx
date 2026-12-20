import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { TRANSITION_POPOVER } from '../lib/motionPresets';

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = (iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function getLocalTodayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toIsoDate(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatCompactDisplay(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${parsed.day} ${MONTH_SHORT[parsed.month]} ${parsed.year}`;
}

interface CalendarCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  openUp: boolean;
}

interface SimpleDatePickerProps {
  id?: string;
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  allowClear?: boolean;
  className?: string;
  align?: 'left' | 'right';
}

export const SimpleDatePicker: React.FC<SimpleDatePickerProps> = ({
  id,
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  ariaLabel,
  disabled = false,
  allowClear = false,
  className = '',
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<CalendarCoords | null>(null);
  const todayIso = useMemo(() => getLocalTodayIso(0), [open]);
  const yesterdayIso = useMemo(() => getLocalTodayIso(-1), [open]);

  const initialView = useMemo(() => {
    const parsed = parseIsoDate(value);
    if (parsed) return { year: parsed.year, month: parsed.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      const parsed = parseIsoDate(value);
      if (parsed) {
        setViewYear(parsed.year);
        setViewMonth(parsed.month);
      } else {
        const now = new Date();
        setViewYear(now.getFullYear());
        setViewMonth(now.getMonth());
      }
    }
  }, [open, value]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 4;
    const panelWidth = Math.min(vw - margin * 2, 276);
    const estHeight = 312;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < estHeight && spaceAbove > spaceBelow;

    let left = align === 'right' ? rect.right - panelWidth : rect.left;
    if (left + panelWidth > vw - margin) left = vw - margin - panelWidth;
    if (left < margin) left = margin;

    setCoords({
      top: openUp ? undefined : rect.bottom + gap,
      bottom: openUp ? vh - rect.top + gap : undefined,
      left,
      width: panelWidth,
      openUp,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && panelRef.current?.contains(target)) return;
      updatePosition();
    };

    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, updatePosition]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(viewYear, viewMonth - 1, d);
      cells.push({
        iso: toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
        day: d,
        inCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        day: d,
        inCurrentMonth: true,
      });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let d = 1; d <= needed; d++) {
        const dt = new Date(viewYear, viewMonth + 1, d);
        cells.push({
          iso: toIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate()),
          day: d,
          inCurrentMonth: false,
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const displayLabel = formatCompactDisplay(value);
  const defaultTriggerStyle =
    'w-full inline-flex items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 min-h-[42px] text-left text-xs font-mono text-slate-800 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || placeholder}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
        }}
        className={`${className || defaultTriggerStyle} inline-flex items-center justify-between gap-1.5 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span
          className={`min-w-0 truncate tabular-nums ${
            displayLabel ? '' : 'text-slate-400 font-sans'
          }`}
        >
          {displayLabel || placeholder}
        </span>
        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                ref={panelRef}
                role="dialog"
                aria-label={ariaLabel || 'Pilih tanggal'}
                initial={{
                  opacity: 0,
                  y: coords.openUp ? 6 : -6,
                  scale: 0.96,
                }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: coords.openUp ? 6 : -6,
                  scale: 0.96,
                }}
                transition={TRANSITION_POPOVER}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  transformOrigin: coords.openUp ? 'bottom center' : 'top center',
                  zIndex: 10000,
                }}
                className="bk-calendar-panel rounded-2xl border border-slate-200/90 bg-white/98 p-3 select-none"
              >
                {/* Header Month Navigation */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <button
                    type="button"
                    onClick={goPrevMonth}
                    aria-label="Bulan sebelumnya"
                    className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="text-center min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {MONTH_NAMES[viewMonth]} {viewYear}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={goNextMonth}
                    aria-label="Bulan berikutnya"
                    className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Weekday Headers */}
                <div className="grid grid-cols-7 gap-0.5 mb-1">
                  {WEEKDAY_HEADERS.map((wd) => (
                    <div
                      key={wd}
                      className="text-center text-[10px] font-semibold text-slate-400 py-1"
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                {/* Day Grid */}
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarCells.map((cell) => {
                    const isSelected = cell.iso === value;
                    const isToday = cell.iso === todayIso;
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => {
                          onChange(cell.iso);
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                        className={`h-8 rounded-lg text-xs tabular-nums font-medium inline-flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-[#1E3A8A] bk-accent-btn text-white font-semibold shadow-xs'
                            : isToday
                              ? 'bg-blue-50 text-[#1E3A8A] bk-accent-soft font-semibold ring-1 ring-inset ring-blue-200'
                              : cell.inCurrentMonth
                                ? 'text-slate-700 hover:bg-slate-100'
                                : 'text-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Shortcut Footer */}
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onChange(todayIso);
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-[10.5px] font-semibold text-[#1E3A8A] bk-accent-soft transition-colors"
                    >
                      Hari ini
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(yesterdayIso);
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[10.5px] font-medium text-slate-700 transition-colors"
                    >
                      Kemarin
                    </button>
                  </div>
                  {allowClear && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md text-[10.5px] font-medium text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <X className="w-3 h-3" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
};
