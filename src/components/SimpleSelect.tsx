import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { TRANSITION_POPOVER } from '../lib/motionPresets';

export interface SimpleSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SimpleSelectProps {
  id?: string;
  value: string;
  options: SimpleSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  searchable?: boolean;
  searchPlaceholder?: string;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

export const SimpleSelect: React.FC<SimpleSelectProps> = ({
  id,
  value,
  options,
  onChange,
  placeholder = 'Pilih...',
  ariaLabel,
  disabled = false,
  className = '',
  menuClassName = '',
  align = 'left',
  searchable,
  searchPlaceholder = 'Cari...',
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showSearch = searchable !== undefined ? searchable : options.length >= 9;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    if (!showSearch) return options;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, showSearch, searchQuery]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 4;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const preferredMax = showSearch ? 284 : 240;
    const openUp = spaceBelow < (showSearch ? 220 : 180) && spaceAbove > spaceBelow;
    const availHeight = openUp ? spaceAbove - gap : spaceBelow - gap;
    const maxHeight = Math.max(140, Math.min(preferredMax, availHeight));

    const minMenuWidth = Math.max(rect.width, showSearch ? 196 : 148);
    const width = Math.min(vw - margin * 2, Math.max(minMenuWidth, rect.width));
    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > vw - margin) left = vw - margin - width;
    if (left < margin) left = margin;

    setCoords({
      top: openUp ? undefined : rect.bottom + gap,
      bottom: openUp ? vh - rect.top + gap : undefined,
      left,
      width,
      maxHeight,
      openUp,
    });
  }, [align, showSearch]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const activeIdx = options.findIndex((o) => o.value === value);
    setHighlightedIdx(activeIdx >= 0 ? activeIdx : 0);
  }, [open, updatePosition, options, value]);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }
    if (showSearch) {
      const raf = requestAnimationFrame(() => {
        // Avoid forcing mobile virtual keyboard jump on narrow touch devices
        if (window.innerWidth >= 768) {
          searchInputRef.current?.focus({ preventScroll: true });
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [open, showSearch]);

  useEffect(() => {
    if (!open) return;
    setHighlightedIdx((prev) => {
      if (filteredOptions.length === 0) return -1;
      if (prev >= 0 && prev < filteredOptions.length) return prev;
      const selIdx = filteredOptions.findIndex((o) => o.value === value);
      return selIdx >= 0 ? selIdx : 0;
    });
  }, [open, filteredOptions, value]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'ArrowDown') {
        if (filteredOptions.length === 0) return;
        e.preventDefault();
        setHighlightedIdx((prev) => {
          const next = prev + 1;
          return next >= filteredOptions.length ? 0 : next;
        });
        return;
      }
      if (e.key === 'ArrowUp') {
        if (filteredOptions.length === 0) return;
        e.preventDefault();
        setHighlightedIdx((prev) => {
          const next = prev - 1;
          return next < 0 ? filteredOptions.length - 1 : next;
        });
        return;
      }
      if (
        e.key === 'Enter' &&
        highlightedIdx >= 0 &&
        filteredOptions[highlightedIdx]
      ) {
        const opt = filteredOptions[highlightedIdx];
        if (!opt.disabled) {
          e.preventDefault();
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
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
  }, [open, filteredOptions, highlightedIdx, onChange, updatePosition]);

  useEffect(() => {
    if (!open || highlightedIdx < 0) return;
    const itemEl = menuRef.current?.querySelector<HTMLElement>(
      `[data-select-idx="${highlightedIdx}"]`,
    );
    itemEl?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIdx]);

  const defaultTriggerStyle =
    'w-full inline-flex items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-left text-slate-800 hover:border-slate-400 focus:outline-none focus:border-[#1E3A8A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
        }}
        className={`${className || defaultTriggerStyle} inline-flex items-center justify-between gap-1.5 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span
          className={`min-w-0 truncate ${
            selectedOption ? '' : 'text-slate-400'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-slate-600' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                ref={menuRef}
                role="listbox"
                aria-label={ariaLabel || placeholder}
                initial={{
                  opacity: 0,
                  y: coords.openUp ? 4 : -4,
                  scale: 0.97,
                }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: coords.openUp ? 4 : -4,
                  scale: 0.97,
                }}
                transition={TRANSITION_POPOVER}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  maxHeight: coords.maxHeight,
                  transformOrigin: coords.openUp ? 'bottom center' : 'top center',
                  zIndex: 10000,
                }}
                className={`bk-dropdown-panel flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white ${menuClassName}`}
              >
                {showSearch && (
                  <div className="p-1.5 border-b border-slate-100 shrink-0 bg-slate-50/70">
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={searchPlaceholder}
                        aria-label={`Cari ${ariaLabel || 'pilihan'}`}
                        className="w-full rounded-lg border border-slate-200 bg-white pl-7 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            searchInputRef.current?.focus();
                          }}
                          aria-label="Hapus pencarian"
                          className="absolute right-1 w-5 h-5 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="overflow-y-auto overscroll-contain p-1 flex-1">
                  {filteredOptions.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-400 text-center">
                      {searchQuery.trim()
                        ? `Tidak ada hasil untuk "${searchQuery.trim()}"`
                        : 'Tidak ada pilihan'}
                    </div>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = opt.value === value;
                      const isHighlighted = idx === highlightedIdx;
                      return (
                        <button
                          key={`${opt.value}-${idx}`}
                          type="button"
                          role="option"
                          data-select-idx={idx}
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => setHighlightedIdx(idx)}
                          onClick={() => {
                            if (opt.disabled) return;
                            onChange(opt.value);
                            setOpen(false);
                            triggerRef.current?.focus();
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 min-h-[34px] text-left text-xs transition-colors ${
                            opt.disabled
                              ? 'text-slate-300 cursor-not-allowed'
                              : isSelected
                                ? 'bg-blue-50 text-[#1E3A8A] font-semibold'
                                : isHighlighted
                                  ? 'bg-slate-100 text-slate-900'
                                  : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="min-w-0 truncate">{opt.label}</span>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                          )}
                        </button>
                      );
                    })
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
