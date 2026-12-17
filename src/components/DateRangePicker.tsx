import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  minDate: string;
  maxDate: string;
  disabled?: boolean;
  onApply: (nextStart: string, nextEnd: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseIso(iso: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return { year: y, month: m, day: d };
}

function toIso(year: number, month1To12: number, day: number): string {
  const dt = new Date(Date.UTC(year, month1To12 - 1, day));
  return dt.toISOString().slice(0, 10);
}

function shiftIso(iso: string, deltaDays: number): string {
  const p = parseIso(iso);
  if (!p) return iso;
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function clampIso(iso: string, minDate: string, maxDate: string): string {
  let out = iso;
  if (minDate && out < minDate) out = minDate;
  if (maxDate && out > maxDate) out = maxDate;
  return out;
}

function diffDaysInclusive(s: string, e: string): number {
  const ps = parseIso(s);
  const pe = parseIso(e);
  if (!ps || !pe) return 0;
  const t1 = Date.UTC(ps.year, ps.month - 1, ps.day);
  const t2 = Date.UTC(pe.year, pe.month - 1, pe.day);
  return Math.max(1, Math.round((t2 - t1) / 86_400_000) + 1);
}

function formatBoxDate(iso: string): string {
  const p = parseIso(iso);
  if (!p) return 'Select date';
  return `${SHORT_MONTHS[p.month - 1]} ${p.day}, ${p.year}`;
}

function formatTriggerDate(iso: string): string {
  const p = parseIso(iso);
  if (!p) return '';
  const dd = String(p.day).padStart(2, '0');
  return `${dd} ${SHORT_MONTHS[p.month - 1]} ${p.year}`;
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isDisabled: boolean;
  colIndex: number; // 0 (Mon) .. 6 (Sun)
}

export function DateRangePicker({
  startDate,
  endDate,
  minDate,
  maxDate,
  disabled = false,
  onApply,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);

  const effectiveStart = startDate || minDate;
  const effectiveEnd = endDate || maxDate;

  const [draftStart, setDraftStart] = useState<string>(effectiveStart);
  const [draftEnd, setDraftEnd] = useState<string>(effectiveEnd);
  const [isPickingEnd, setIsPickingEnd] = useState<boolean>(false);
  const [hoverDate, setHoverDate] = useState<string | null>(null);

  const [viewYear, setViewYear] = useState<number>(() => {
    const p = parseIso(effectiveEnd || maxDate) || parseIso(new Date().toISOString().slice(0, 10));
    return p ? p.year : new Date().getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const p = parseIso(effectiveEnd || maxDate) || parseIso(new Date().toISOString().slice(0, 10));
    return p ? p.month : new Date().getMonth() + 1;
  });

  const [daysUpToAnchorInput, setDaysUpToAnchorInput] = useState<string>('');
  const [daysFromStartInput, setDaysFromStartInput] = useState<string>('');

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const anchorIso = useMemo(() => {
    if (minDate && maxDate) {
      if (todayIso >= minDate && todayIso <= maxDate) return todayIso;
      return maxDate;
    }
    return maxDate || todayIso;
  }, [minDate, maxDate, todayIso]);

  const anchorIsToday = anchorIso === todayIso;

  // Sync draft state each time modal opens
  const openModal = () => {
    if (disabled || !minDate || !maxDate) return;
    const initS = startDate || minDate;
    const initE = endDate || maxDate;
    setDraftStart(initS);
    setDraftEnd(initE);
    setIsPickingEnd(false);
    setHoverDate(null);

    const focus = parseIso(initE) || parseIso(maxDate);
    if (focus) {
      setViewYear(focus.year);
      setViewMonth(focus.month);
    }
    setOpen(true);
  };

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Keep left-sidebar numeric inputs synchronized with current draft range
  useEffect(() => {
    if (!draftStart || !draftEnd) {
      setDaysUpToAnchorInput('');
      setDaysFromStartInput('');
      return;
    }
    const span = diffDaysInclusive(draftStart, draftEnd);
    if (draftEnd === anchorIso) {
      setDaysUpToAnchorInput(String(span));
    } else {
      setDaysUpToAnchorInput('');
    }
    if (draftStart === minDate) {
      setDaysFromStartInput(String(span));
    } else {
      setDaysFromStartInput('');
    }
  }, [draftStart, draftEnd, anchorIso, minDate]);

  const yearOptions = useMemo(() => {
    const pMin = parseIso(minDate);
    const pMax = parseIso(maxDate);
    const minY = pMin ? pMin.year : new Date().getFullYear() - 2;
    const maxY = pMax ? pMax.year : new Date().getFullYear() + 1;
    const startY = Math.min(minY, maxY, viewYear);
    const endY = Math.max(minY, maxY, viewYear);
    const out: number[] = [];
    for (let y = startY; y <= endY; y++) out.push(y);
    return out;
  }, [minDate, maxDate, viewYear]);

  // Build 42-cell (6-week) Monday-first calendar grid for (viewYear, viewMonth)
  const calendarCells = useMemo<CalendarCell[]>(() => {
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    // getUTCDay(): 0 = Sun, 1 = Mon .. 6 = Sat -> convert to Monday-first 0..6
    const jsDay = firstOfMonth.getUTCDay();
    const leadingDays = (jsDay + 6) % 7;

    const gridStart = new Date(Date.UTC(viewYear, viewMonth - 1, 1 - leadingDays));
    const cells: CalendarCell[] = [];

    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart.getTime() + i * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const inCurrentMonth = dt.getUTCFullYear() === viewYear && m === viewMonth;
      const isDisabled =
        (Boolean(minDate) && iso < minDate) || (Boolean(maxDate) && iso > maxDate);

      cells.push({
        iso,
        day: d,
        inCurrentMonth,
        isDisabled,
        colIndex: i % 7,
      });
    }
    return cells;
  }, [viewYear, viewMonth, minDate, maxDate]);

  const navigateMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth() + 1);
  };

  const applyPresetRange = (s: string, e: string) => {
    const cs = clampIso(s <= e ? s : e, minDate, maxDate);
    const ce = clampIso(s <= e ? e : s, minDate, maxDate);
    setDraftStart(cs);
    setDraftEnd(ce);
    setIsPickingEnd(false);
    setHoverDate(null);
    const focus = parseIso(ce);
    if (focus) {
      setViewYear(focus.year);
      setViewMonth(focus.month);
    }
  };

  // Compute Monday-based week boundaries around anchorIso
  const presets = useMemo(() => {
    const aParsed = parseIso(anchorIso);
    if (!aParsed) return [];

    const aDate = new Date(Date.UTC(aParsed.year, aParsed.month - 1, aParsed.day));
    const weekdayMon0 = (aDate.getUTCDay() + 6) % 7;
    const thisWeekStart = shiftIso(anchorIso, -weekdayMon0);
    const lastWeekStart = shiftIso(thisWeekStart, -7);
    const lastWeekEnd = shiftIso(thisWeekStart, -1);

    const thisMonthStart = toIso(aParsed.year, aParsed.month, 1);
    const prevMonthEndDt = new Date(Date.UTC(aParsed.year, aParsed.month - 1, 0));
    const prevMonthStartDt = new Date(
      Date.UTC(prevMonthEndDt.getUTCFullYear(), prevMonthEndDt.getUTCMonth(), 1),
    );
    const lastMonthStart = prevMonthStartDt.toISOString().slice(0, 10);
    const lastMonthEnd = prevMonthEndDt.toISOString().slice(0, 10);

    const items: Array<{ id: string; label: string; start: string; end: string }> = [
      {
        id: 'all',
        label: 'All Loaded Dates',
        start: minDate,
        end: maxDate,
      },
      {
        id: 'latest',
        label: anchorIsToday ? 'Today' : 'Latest Day',
        start: anchorIso,
        end: anchorIso,
      },
      {
        id: 'yesterday',
        label: anchorIsToday ? 'Yesterday' : 'Previous Day',
        start: clampIso(shiftIso(anchorIso, -1), minDate, maxDate),
        end: clampIso(shiftIso(anchorIso, -1), minDate, maxDate),
      },
      {
        id: 'this-week',
        label: 'This Week',
        start: clampIso(thisWeekStart, minDate, maxDate),
        end: anchorIso,
      },
      {
        id: 'last-week',
        label: 'Last Week',
        start: clampIso(lastWeekStart, minDate, maxDate),
        end: clampIso(lastWeekEnd, minDate, maxDate),
      },
      {
        id: 'this-month',
        label: 'This Month',
        start: clampIso(thisMonthStart, minDate, maxDate),
        end: anchorIso,
      },
      {
        id: 'last-month',
        label: 'Last Month',
        start: clampIso(lastMonthStart, minDate, maxDate),
        end: clampIso(lastMonthEnd, minDate, maxDate),
      },
    ];

    return items.filter((item) => item.start <= item.end && item.end >= minDate && item.start <= maxDate);
  }, [anchorIso, anchorIsToday, minDate, maxDate]);

  const handleDayClick = (cell: CalendarCell) => {
    if (cell.isDisabled) return;

    if (!isPickingEnd) {
      setDraftStart(cell.iso);
      setDraftEnd(cell.iso);
      setIsPickingEnd(true);
      setHoverDate(cell.iso);
    } else {
      const s = cell.iso < draftStart ? cell.iso : draftStart;
      const e = cell.iso < draftStart ? draftStart : cell.iso;
      setDraftStart(s);
      setDraftEnd(e);
      setIsPickingEnd(false);
      setHoverDate(null);
    }

    if (!cell.inCurrentMonth) {
      const p = parseIso(cell.iso);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    }
  };

  // Visual highlight bounds (supports live hover preview while picking end date)
  const previewBounds = useMemo(() => {
    if (isPickingEnd && hoverDate) {
      const s = hoverDate < draftStart ? hoverDate : draftStart;
      const e = hoverDate < draftStart ? draftStart : hoverDate;
      return { s, e };
    }
    return { s: draftStart, e: draftEnd };
  }, [isPickingEnd, hoverDate, draftStart, draftEnd]);

  const handleApplyClick = () => {
    if (draftStart === minDate && draftEnd === maxDate) {
      onApply('', '');
    } else {
      onApply(draftStart, draftEnd);
    }
    setOpen(false);
  };

  const handleDaysUpToAnchorChange = (raw: string) => {
    setDaysUpToAnchorInput(raw);
    const num = Math.floor(Number(raw));
    if (Number.isFinite(num) && num >= 1) {
      const clampedDays = Math.min(3650, num);
      const s = clampIso(shiftIso(anchorIso, -(clampedDays - 1)), minDate, maxDate);
      setDraftStart(s);
      setDraftEnd(anchorIso);
      setIsPickingEnd(false);
      setHoverDate(null);
      const p = parseIso(anchorIso);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    }
  };

  const handleDaysFromStartChange = (raw: string) => {
    setDaysFromStartInput(raw);
    const num = Math.floor(Number(raw));
    if (Number.isFinite(num) && num >= 1 && minDate) {
      const clampedDays = Math.min(3650, num);
      const e = clampIso(shiftIso(minDate, clampedDays - 1), minDate, maxDate);
      setDraftStart(minDate);
      setDraftEnd(e);
      setIsPickingEnd(false);
      setHoverDate(null);
      const p = parseIso(e);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    }
  };

  const hasCustomFilter = Boolean(startDate || endDate);
  const triggerText =
    effectiveStart && effectiveEnd
      ? `${formatTriggerDate(effectiveStart)} - ${formatTriggerDate(effectiveEnd)}`
      : 'Select Date Range';

  const draftSpanDays =
    previewBounds.s && previewBounds.e ? diffDaysInclusive(previewBounds.s, previewBounds.e) : 0;

  return (
    <>
      {/* Trigger Field */}
      <button
        type="button"
        disabled={disabled || !minDate || !maxDate}
        onClick={openModal}
        aria-label="Open Date Range Picker"
        className={`inline-flex items-center justify-between gap-3 px-3.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-w-[235px] ${
          hasCustomFilter
            ? 'bg-white border-[#1C1C1A] text-[#1C1C1A] font-medium'
            : 'bg-white border-[#C6C1B5] hover:border-[#1C1C1A] text-[#1C1C1A]'
        }`}
      >
        <span className="font-mono tabular-nums truncate">{triggerText}</span>
        <Calendar className="w-3.5 h-3.5 text-[#5E5C56] shrink-0" />
      </button>

      {/* Date Range Modal Dialog */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1C1A]/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Date Range Selector"
        >
          <div
            className="bg-white border border-[#C6C1B5] rounded-xl shadow-xl w-full max-w-[660px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[#DDD9CE] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#1C1C1A]">Date Range</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close date range modal"
                className="p-1 rounded-md text-[#5E5C56] hover:text-[#1C1C1A] hover:bg-[#EFECE5] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex flex-col sm:flex-row">
              {/* Left Sidebar: Presets + N-Day Inputs */}
              <div className="sm:w-[215px] shrink-0 border-b sm:border-b-0 sm:border-r border-[#DDD9CE] bg-[#FAF9F5] p-3 flex flex-col justify-between gap-3">
                <div className="space-y-0.5">
                  {presets.map((preset) => {
                    const active =
                      !isPickingEnd && draftStart === preset.start && draftEnd === preset.end;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPresetRange(preset.start, preset.end)}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1C1C1A] text-[#F6F5F0] font-medium'
                            : 'text-[#1C1C1A] hover:bg-[#EFECE5]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[#DDD9CE] space-y-2.5">
                  <label className="flex items-center gap-2 text-xs text-[#5E5C56]">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      placeholder="-"
                      value={daysUpToAnchorInput}
                      onChange={(e) => handleDaysUpToAnchorChange(e.target.value)}
                      className="w-12 px-1.5 py-1 text-center font-mono tabular-nums text-xs bg-white border border-[#C6C1B5] rounded-md text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A]"
                    />
                    <span className="leading-tight">
                      days up to {anchorIsToday ? 'today' : 'latest'}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-[#5E5C56]">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      placeholder="-"
                      value={daysFromStartInput}
                      onChange={(e) => handleDaysFromStartChange(e.target.value)}
                      className="w-12 px-1.5 py-1 text-center font-mono tabular-nums text-xs bg-white border border-[#C6C1B5] rounded-md text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A]"
                    />
                    <span className="leading-tight">days from start</span>
                  </label>
                </div>
              </div>

              {/* Right Panel: Selected Date Boxes + Month/Year Nav + Calendar Grid */}
              <div className="flex-1 p-4 space-y-3.5">
                {/* Top Readout Boxes */}
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={`px-3 py-2 rounded-lg border text-center text-xs font-mono tabular-nums ${
                      !isPickingEnd
                        ? 'bg-[#FAF9F5] border-[#C6C1B5] text-[#1C1C1A]'
                        : 'bg-[#FAF9F5] border-[#DDD9CE] text-[#5E5C56]'
                    }`}
                  >
                    {formatBoxDate(previewBounds.s)}
                  </div>
                  <div
                    className={`px-3 py-2 rounded-lg border text-center text-xs font-mono tabular-nums ${
                      isPickingEnd
                        ? 'bg-white border-[#1C1C1A] text-[#1C1C1A] font-semibold'
                        : 'bg-[#FAF9F5] border-[#C6C1B5] text-[#1C1C1A]'
                    }`}
                  >
                    {formatBoxDate(previewBounds.e)}
                  </div>
                </div>

                {/* Month & Year Navigation */}
                <div className="flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => navigateMonth(-1)}
                    aria-label="Previous month"
                    className="p-1.5 rounded-lg border border-transparent hover:border-[#DDD9CE] hover:bg-[#FAF9F5] text-[#1C1C1A] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Select month"
                      value={viewMonth}
                      onChange={(e) => setViewMonth(Number(e.target.value))}
                      className="bg-white border border-[#C6C1B5] rounded-lg px-2.5 py-1 text-xs font-medium text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A] cursor-pointer"
                    >
                      {MONTH_NAMES.map((name, idx) => (
                        <option key={name} value={idx + 1}>
                          {name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Select year"
                      value={viewYear}
                      onChange={(e) => setViewYear(Number(e.target.value))}
                      className="bg-white border border-[#C6C1B5] rounded-lg px-2.5 py-1 text-xs font-mono font-medium text-[#1C1C1A] focus:outline-none focus:border-[#1C1C1A] cursor-pointer"
                    >
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateMonth(1)}
                    aria-label="Next month"
                    className="p-1.5 rounded-lg border border-transparent hover:border-[#DDD9CE] hover:bg-[#FAF9F5] text-[#1C1C1A] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Weekday Headers (Mon - Sun) */}
                <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#5E5C56]">
                  {WEEKDAYS.map((wd) => (
                    <div key={wd} className="py-1">
                      {wd}
                    </div>
                  ))}
                </div>

                {/* 42-Day Calendar Grid */}
                <div
                  className="grid grid-cols-7 gap-y-1"
                  onMouseLeave={() => {
                    if (isPickingEnd) setHoverDate(null);
                  }}
                >
                  {calendarCells.map((cell) => {
                    const isStart = cell.iso === previewBounds.s;
                    const isEnd = cell.iso === previewBounds.e;
                    const inRange =
                      Boolean(previewBounds.s && previewBounds.e) &&
                      cell.iso >= previewBounds.s &&
                      cell.iso <= previewBounds.e;
                    const isSingleDayRange = isStart && isEnd;
                    const isAnchor = cell.iso === anchorIso;

                    // Connected range-band background across the row in warm UI stone (#EFECE5)
                    const showFullBand = inRange && !isStart && !isEnd;
                    const showRightHalfBand = inRange && isStart && !isSingleDayRange;
                    const showLeftHalfBand = inRange && isEnd && !isSingleDayRange;

                    return (
                      <div
                        key={cell.iso}
                        className="relative h-9 flex items-center justify-center"
                        onMouseEnter={() => {
                          if (isPickingEnd && !cell.isDisabled) {
                            setHoverDate(cell.iso);
                          }
                        }}
                      >
                        {showFullBand && (
                          <div
                            className={`absolute inset-y-0.5 inset-x-0 bg-[#EFECE5] ${
                              cell.colIndex === 0 ? 'rounded-l-full' : ''
                            } ${cell.colIndex === 6 ? 'rounded-r-full' : ''}`}
                          />
                        )}
                        {showRightHalfBand && (
                          <div className="absolute inset-y-0.5 left-1/2 right-0 bg-[#EFECE5]" />
                        )}
                        {showLeftHalfBand && (
                          <div className="absolute inset-y-0.5 left-0 right-1/2 bg-[#EFECE5]" />
                        )}

                        <button
                          type="button"
                          disabled={cell.isDisabled}
                          onClick={() => handleDayClick(cell)}
                          title={
                            cell.isDisabled
                              ? `Outside loaded data (${minDate} to ${maxDate})`
                              : cell.iso
                          }
                          className={`relative z-10 w-8 h-8 rounded-full text-xs font-mono tabular-nums flex items-center justify-center transition-colors ${
                            cell.isDisabled
                              ? 'text-[#C6C1B5] cursor-not-allowed'
                              : isStart || isEnd
                                ? 'bg-[#1C1C1A] text-[#F6F5F0] font-semibold cursor-pointer'
                                : inRange
                                  ? 'text-[#1C1C1A] font-medium hover:bg-[#DDD9CE] cursor-pointer'
                                  : cell.inCurrentMonth
                                    ? 'text-[#1C1C1A] hover:bg-[#EFECE5] cursor-pointer'
                                    : 'text-[#8E8A80] hover:bg-[#EFECE5] cursor-pointer'
                          } ${
                            isAnchor && !isStart && !isEnd && !cell.isDisabled
                              ? 'ring-1 ring-inset ring-[#1C1C1A]'
                              : ''
                          }`}
                        >
                          {cell.day}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[#DDD9CE] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#5E5C56] font-mono tabular-nums">
                {isPickingEnd ? (
                  <span className="text-[#1C1C1A] font-sans font-medium">
                    Click an end date to complete range
                  </span>
                ) : (
                  <span>
                    {draftSpanDays} {draftSpanDays === 1 ? 'day' : 'days'} selected
                    {draftStart === minDate && draftEnd === maxDate ? ' (All loaded dates)' : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#C6C1B5] bg-white text-xs font-medium text-[#1C1C1A] hover:border-[#1C1C1A] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyClick}
                  className="px-4 py-1.5 rounded-lg bg-[#1C1C1A] text-[#F6F5F0] hover:bg-[#333330] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
