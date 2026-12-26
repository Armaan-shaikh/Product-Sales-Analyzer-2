import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableMultiSelectOption {
  value: string;
  label: string;
  hint?: string;
  badge?: string;
  muted?: boolean;
}

interface SearchableMultiSelectProps {
  values: string[];
  onChange: (values: string[]) => void;
  options: SearchableMultiSelectOption[];
  allLabel?: string;
  itemNoun?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  variant?: 'default' | 'compact' | 'pill' | 'pill-lg';
  className?: string;
}

export function SearchableMultiSelect({
  values,
  onChange,
  options,
  allLabel = 'All Options',
  itemNoun = 'selected',
  searchPlaceholder = 'Type to search…',
  disabled = false,
  ariaLabel,
  id,
  variant = 'default',
  className = '',
}: SearchableMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuRect, setMenuRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedSet = useMemo(() => new Set(values), [values]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const computeRect = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minMenuWidth = Math.max(rect.width, 250);
    const maxAllowedLeft = Math.max(8, window.innerWidth - minMenuWidth - 8);
    const left = Math.min(Math.max(8, rect.left), maxAllowedLeft);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < 300 && spaceAbove > spaceBelow;
    setMenuRect({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: minMenuWidth,
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    computeRect();
    setQuery('');

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);

    const handleScrollOrResize = () => computeRect();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  const selectAllShown = () => {
    const merged = new Set(values);
    for (const opt of filteredOptions) {
      merged.add(opt.value);
    }
    const next = Array.from(merged);
    if (options.length > 0 && next.length === options.length && !query.trim()) {
      // Empty list canonically represents "All"
      onChange([]);
    } else {
      onChange(next);
    }
  };

  const clearSelection = () => {
    onChange([]);
  };

  const summaryText = useMemo(() => {
    if (values.length === 0) return allLabel;
    if (values.length === 1) {
      const found = options.find((o) => o.value === values[0]);
      return found ? found.label : values[0];
    }
    return `${values.length} ${itemNoun}`;
  }, [values, options, allLabel, itemNoun]);

  const buttonSizeClasses =
    variant === 'pill-lg'
      ? 'px-4 py-2.5 text-sm font-semibold rounded-full bg-white border border-[#C6C1B5] shadow-sm'
      : variant === 'pill'
        ? 'px-3 py-1.5 text-xs rounded-full bg-white border border-[#C6C1B5]'
        : variant === 'compact'
          ? 'px-2.5 py-1.5 text-xs rounded-lg bg-[#FAF9F5] border border-[#C6C1B5]'
          : 'px-3 py-2 text-xs sm:text-sm rounded-lg bg-white border border-[#C6C1B5]';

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
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-between gap-2 text-left text-[#1C1C1A] transition-colors focus:outline-none focus:border-[#1C1C1A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${buttonSizeClasses} ${
          values.length > 0 ? 'ring-1 ring-[#16A34A]/40 border-[#16A34A]/60' : ''
        } ${className}`}
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          <span className="truncate">{summaryText}</span>
          {values.length > 1 && (
            <span className="inline-flex items-center justify-center px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[#16A34A] text-white shrink-0">
              {values.length}
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1 shrink-0">
          {values.length > 0 && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              title={`Reset to ${allLabel}`}
              onClick={(e) => {
                e.stopPropagation();
                clearSelection();
              }}
              className="p-0.5 rounded-full hover:bg-[#EFECE5] text-[#5E5C56] hover:text-[#1C1C1A]"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`${variant === 'pill-lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} text-[#5E5C56] shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {open &&
        menuRect &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-multiselectable="true"
            aria-label={ariaLabel || allLabel}
            style={{
              position: 'fixed',
              left: `${menuRect.left}px`,
              top: menuRect.openUp ? undefined : `${menuRect.top}px`,
              bottom: menuRect.openUp ? `${window.innerHeight - menuRect.top}px` : undefined,
              width: `${menuRect.width}px`,
              zIndex: 130,
            }}
            className="bg-white border border-[#C6C1B5] rounded-xl shadow-xl overflow-hidden"
          >
            {/* Search bar */}
            <div className="p-2 border-b border-[#EFECE5] bg-[#FAF9F5] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#5E5C56] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                    triggerRef.current?.focus();
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full text-xs bg-transparent text-[#1C1C1A] placeholder:text-[#8A877F] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-0.5 text-[#5E5C56] hover:text-[#1C1C1A] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Quick action bar */}
            <div className="px-2.5 py-1.5 border-b border-[#EFECE5] bg-[#FAF9F5] flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearSelection}
                  className={`font-medium cursor-pointer hover:underline ${
                    values.length === 0 ? 'text-[#15803D] font-semibold' : 'text-[#5E5C56]'
                  }`}
                >
                  {allLabel}
                </button>
                <span className="text-[#C6C1B5]">·</span>
                <button
                  type="button"
                  onClick={selectAllShown}
                  className="font-medium text-[#5E5C56] hover:text-[#1C1C1A] hover:underline cursor-pointer"
                >
                  Select shown ({filteredOptions.length})
                </button>
              </div>
              {values.length > 0 && (
                <span className="font-mono text-[10px] text-[#15803D] font-semibold">
                  {values.length} picked
                </span>
              )}
            </div>

            {/* Options list with checkboxes */}
            <div className="max-h-64 overflow-y-auto py-1">
              <button
                type="button"
                role="option"
                aria-selected={values.length === 0}
                onClick={clearSelection}
                className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer border-b border-[#EFECE5]/70 ${
                  values.length === 0
                    ? 'bg-[#DCFCE7]/50 text-[#15803D] font-semibold'
                    : 'text-[#1C1C1A] hover:bg-[#FAF9F5]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                      values.length === 0
                        ? 'bg-[#16A34A] border-[#16A34A] text-white'
                        : 'border-[#C6C1B5] bg-white'
                    }`}
                  >
                    {values.length === 0 && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span className="truncate">{allLabel}</span>
                </span>
              </button>

              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-xs text-center text-[#5E5C56]">
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = selectedSet.has(opt.value);
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => toggleValue(opt.value)}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#DCFCE7]/45 text-[#1C1C1A] font-medium'
                          : opt.muted
                            ? 'text-[#5E5C56] hover:bg-[#FAF9F5]'
                            : 'text-[#1C1C1A] hover:bg-[#FAF9F5]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#16A34A] border-[#16A34A] text-white'
                              : 'border-[#C6C1B5] bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span className="truncate">
                          {opt.label}
                          {opt.hint && (
                            <span className="ml-1.5 text-[11px] text-[#5E5C56] font-normal">
                              ({opt.hint})
                            </span>
                          )}
                        </span>
                      </span>
                      {opt.badge && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] shrink-0 whitespace-nowrap">
                          {opt.badge}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-3 py-1.5 border-t border-[#EFECE5] bg-[#FAF9F5] flex items-center justify-between text-[11px] text-[#5E5C56]">
              <span>Pick one or multiple</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="font-semibold text-[#15803D] hover:underline cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
