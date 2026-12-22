import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableSelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SearchableSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  variant?: 'default' | 'compact' | 'pill' | 'pill-lg';
  className?: string;
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Select option…',
  searchPlaceholder = 'Type to search…',
  disabled = false,
  ariaLabel,
  id,
  variant = 'default',
  className = '',
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuRect, setMenuRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.hint && opt.hint.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const computeRect = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minMenuWidth = Math.max(rect.width, 220);
    const maxAllowedLeft = Math.max(8, window.innerWidth - minMenuWidth - 8);
    const left = Math.min(Math.max(8, rect.left), maxAllowedLeft);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < 260 && spaceAbove > spaceBelow;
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
    const selectedIdx = options.findIndex((o) => o.value === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);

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

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
  }, [query, open]);

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    triggerRef.current?.focus();
  };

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
        className={`inline-flex items-center justify-between gap-2 text-left text-[#1C1C1A] transition-colors focus:outline-none focus:border-[#1C1C1A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${buttonSizeClasses} ${className}`}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`${variant === 'pill-lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} text-[#5E5C56] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        menuRect &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel || placeholder}
            style={{
              position: 'fixed',
              left: `${menuRect.left}px`,
              top: menuRect.openUp ? undefined : `${menuRect.top}px`,
              bottom: menuRect.openUp ? `${window.innerHeight - menuRect.top}px` : undefined,
              width: `${menuRect.width}px`,
              zIndex: 120,
            }}
            className="bg-white border border-[#C6C1B5] rounded-xl shadow-lg overflow-hidden"
          >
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
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIndex((prev) =>
                      filteredOptions.length === 0 ? 0 : (prev + 1) % filteredOptions.length,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIndex((prev) =>
                      filteredOptions.length === 0
                        ? 0
                        : (prev - 1 + filteredOptions.length) % filteredOptions.length,
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const picked = filteredOptions[activeIndex];
                    if (picked) selectValue(picked.value);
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

            <div className="max-h-64 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-xs text-center text-[#5E5C56]">
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectValue(opt.value)}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#EFECE5] text-[#1C1C1A] font-medium'
                          : isHighlighted
                            ? 'bg-[#FAF9F5] text-[#1C1C1A]'
                            : 'text-[#1C1C1A] hover:bg-[#FAF9F5]'
                      }`}
                    >
                      <span className="truncate">
                        {opt.label}
                        {opt.hint && (
                          <span className="ml-1.5 text-[11px] text-[#5E5C56] font-normal">
                            ({opt.hint})
                          </span>
                        )}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
