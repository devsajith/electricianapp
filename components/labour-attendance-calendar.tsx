"use client";

import React, { useState, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  IndianRupee,
  Building2,
  Trash2,
  Plus,
  AlertCircle,
  Sun,
  Sunset,
  Zap,
  XCircle,
  Wallet,
  Wrench,
  Pencil,
} from "lucide-react";
import { LabourEntry } from "@/lib/types/labour";
import { Button } from "@/components/ui/button";

export type DayStatus = "full_day" | "half_day" | "overtime" | "absent" | "payment_only" | "none";

function formatOtTachShort(ot: number): string {
  if (ot === 0.5) return "Half Day";
  if (ot === 1) return "Full Day";
  return `${Number.isInteger(ot) ? ot : ot.toFixed(1)} Days`;
}

function formatOtCellTag(ot: number): string {
  if (ot === 0.5) return "+½ Day OT";
  if (ot === 1) return "+1 Day OT";
  return `+${Number.isInteger(ot) ? ot : ot.toFixed(1)}d OT`;
}

export function getDayAttendanceStatus(list: LabourEntry[]): {
  status: DayStatus;
  otHours: number;
  totalWage: number;
  label: string;
} {
  if (!list || list.length === 0) {
    return { status: "none", otHours: 0, totalWage: 0, label: "No Record" };
  }

  let hasAbsent = false;
  let hasOt = false;
  let otHours = 0;
  let totalTach = 0;
  let hasPaymentOnly = false;
  let totalWage = 0;

  for (const e of list) {
    const tach = Number(e.tach) || 0;
    const ot = Number(e.ot) || 0;
    const wage = Number(e.amount_paid ?? e.amount) || 0;
    totalWage += wage;

    if (e.attendance_status === "payment_only" || (tach === 0 && ot === 0 && wage > 0)) {
      hasPaymentOnly = true;
    } else if (e.attendance_status === "absent" || (tach === 0 && ot === 0 && wage === 0)) {
      hasAbsent = true;
    } else {
      totalTach += tach;
      if (ot > 0) {
        hasOt = true;
        otHours += ot;
      }
    }
  }

  if (hasOt) {
    const otTag = formatOtCellTag(otHours);
    if (totalTach >= 1) return { status: "overtime", otHours, totalWage, label: `1 Day ${otTag}` };
    if (totalTach >= 0.5) return { status: "overtime", otHours, totalWage, label: `½ Day ${otTag}` };
    return { status: "overtime", otHours, totalWage, label: otTag };
  }
  if (totalTach >= 1) return { status: "full_day", otHours: 0, totalWage, label: "Full Day" };
  if (totalTach >= 0.5) return { status: "half_day", otHours: 0, totalWage, label: "Half Day" };
  if (hasAbsent) return { status: "absent", otHours: 0, totalWage, label: "Absent" };
  if (hasPaymentOnly) return { status: "payment_only", otHours: 0, totalWage, label: "Payment" };

  return { status: "full_day", otHours: 0, totalWage, label: "Full Day" };
}

interface LabourAttendanceCalendarProps {
  entries: LabourEntry[];
  workerName: string;
  onAddAttendanceForDate: (dateStr: string, entryToEdit?: LabourEntry) => void;
  onDeleteEntry?: (entryId: string, amount: number) => void;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDateBadge(dateStr?: string): string {
  if (!dateStr) return "";
  try {
    const [y, m, d] = dateStr.split("T")[0].split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function LabourAttendanceCalendar({
  entries,
  workerName,
  onAddAttendanceForDate,
  onDeleteEntry,
}: LabourAttendanceCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const todayDateStr = useMemo(() => {
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, [today]);

  // Current view month & year
  const [viewDate, setViewDate] = useState<Date>(() => new Date());
  // Selected date on calendar (null means show all dates)
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);

  const viewYear = viewDate.getFullYear();
  const viewMonth = viewDate.getMonth();

  // Index entries by normalized YYYY-MM-DD
  const entriesByDate = useMemo(() => {
    const map: Record<string, LabourEntry[]> = {};
    for (const e of entries) {
      if (!e.date) continue;
      const d = e.date.split("T")[0].trim();
      if (!map[d]) map[d] = [];
      map[d].push(e);
    }
    return map;
  }, [entries]);

  // All entries for current month view (sorted newest to oldest)
  const currentMonthEntries = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
    const list = entries.filter((e) => e.date && e.date.startsWith(prefix));
    return [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }, [entries, viewYear, viewMonth]);

  // Monthly statistics categorized by the 4 attendance types
  const monthlyStats = useMemo(() => {
    let fullDaysCount = 0;
    let halfDaysCount = 0;
    let otHoursCount = 0;
    let absentCount = 0;
    let totalWages = 0;
    let totalRegularTach = 0;

    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;

    Object.entries(entriesByDate).forEach(([dStr, list]) => {
      if (dStr.startsWith(prefix)) {
        let dayTach = 0;
        let dayOt = 0;
        let dayAbsent = false;

        for (const e of list) {
          const tach = Number(e.tach) || 0;
          const ot = Number(e.ot) || 0;
          const wage = Number(e.amount_paid ?? e.amount) || 0;
          totalWages += wage;

          if (e.attendance_status === "absent" || (tach === 0 && ot === 0 && wage === 0 && e.attendance_status !== "payment_only")) {
            dayAbsent = true;
          } else if (e.attendance_status !== "payment_only") {
            dayTach += tach;
            dayOt += ot;
          }
        }

        totalRegularTach += dayTach;
        otHoursCount += dayOt;
        if (dayTach >= 1) {
          fullDaysCount += 1;
        } else if (dayTach >= 0.5) {
          halfDaysCount += 1;
        } else if (dayAbsent && dayOt === 0) {
          absentCount += 1;
        }
      }
    });

    const totalWorkingDays = totalRegularTach;

    return {
      fullDaysCount,
      halfDaysCount,
      otHoursCount,
      absentCount,
      totalWorkingDays,
      totalWages,
    };
  }, [entriesByDate, viewYear, viewMonth]);

  // Generate grid days for current month
  const calendarGrid = useMemo(() => {
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      dayNumber: number;
      dateStr: string;
      isCurrentMonth: boolean;
      statusInfo: ReturnType<typeof getDayAttendanceStatus>;
      entriesList: LabourEntry[];
      isToday: boolean;
    }> = [];

    // Previous month padding days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const pDay = daysInPrevMonth - i;
      const pMonth = viewMonth === 0 ? 11 : viewMonth - 1;
      const pYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      const dStr = `${pYear}-${String(pMonth + 1).padStart(2, "0")}-${String(pDay).padStart(2, "0")}`;
      const dayEntries = entriesByDate[dStr] || [];

      cells.push({
        dayNumber: pDay,
        dateStr: dStr,
        isCurrentMonth: false,
        statusInfo: getDayAttendanceStatus(dayEntries),
        entriesList: dayEntries,
        isToday: dStr === todayDateStr,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dayEntries = entriesByDate[dStr] || [];

      cells.push({
        dayNumber: d,
        dateStr: dStr,
        isCurrentMonth: true,
        statusInfo: getDayAttendanceStatus(dayEntries),
        entriesList: dayEntries,
        isToday: dStr === todayDateStr,
      });
    }

    // Next month padding days to complete 35 or 42 cells
    const remaining = 7 - (cells.length % 7);
    if (remaining < 7) {
      for (let n = 1; n <= remaining; n++) {
        const nMonth = viewMonth === 11 ? 0 : viewMonth + 1;
        const nYear = viewMonth === 11 ? viewYear + 1 : viewYear;
        const dStr = `${nYear}-${String(nMonth + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
        const dayEntries = entriesByDate[dStr] || [];

        cells.push({
          dayNumber: n,
          dateStr: dStr,
          isCurrentMonth: false,
          statusInfo: getDayAttendanceStatus(dayEntries),
          entriesList: dayEntries,
          isToday: dStr === todayDateStr,
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth, entriesByDate, todayDateStr]);

  const handlePrevMonth = () => {
    setViewDate(new Date(viewYear, viewMonth - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(new Date(viewYear, viewMonth + 1, 1));
  };

  const handleJumpToToday = () => {
    const now = new Date();
    setViewDate(now);
    setSelectedDateStr(todayDateStr);
  };

  const handlePrevDay = () => {
    try {
      const baseStr = selectedDateStr || todayDateStr;
      const [y, m, d] = baseStr.split("-").map(Number);
      const prev = new Date(y, m - 1, d - 1);
      const prevStr = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-${String(prev.getDate()).padStart(2, "0")}`;
      setSelectedDateStr(prevStr);
      if (prev.getMonth() !== viewMonth || prev.getFullYear() !== viewYear) {
        setViewDate(new Date(prev.getFullYear(), prev.getMonth(), 1));
      }
    } catch {}
  };

  const handleNextDay = () => {
    try {
      const baseStr = selectedDateStr || todayDateStr;
      const [y, m, d] = baseStr.split("-").map(Number);
      const next = new Date(y, m - 1, d + 1);
      const nextStr = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
      setSelectedDateStr(nextStr);
      if (next.getMonth() !== viewMonth || next.getFullYear() !== viewYear) {
        setViewDate(new Date(next.getFullYear(), next.getMonth(), 1));
      }
    } catch {}
  };

  // Selected date entries & details
  const selectedEntries = selectedDateStr ? entriesByDate[selectedDateStr] || [] : [];
  const selectedDayStatus = getDayAttendanceStatus(selectedEntries);

  const selectedDateFormatted = useMemo(() => {
    if (!selectedDateStr) return "";
    try {
      const [y, m, d] = selectedDateStr.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      return dt.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    } catch {
      return selectedDateStr;
    }
  }, [selectedDateStr]);

  return (
    <div className="space-y-4">
      {/* 1. Month Navigation & 4-Option Attendance Summary */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#262832] shadow-xs space-y-4">
        {/* Navigation Row */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono">
                  Total: {Number.isInteger(monthlyStats.totalWorkingDays) ? monthlyStats.totalWorkingDays : monthlyStats.totalWorkingDays.toFixed(1)} Shifts
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Attendance sheet for <strong className="text-slate-800 dark:text-slate-200">{workerName}</strong> (2 Half = 1 Shift)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleJumpToToday}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#20222a] dark:hover:bg-[#282a35] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2f3240] transition-colors"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous Month"
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#20222a] dark:hover:bg-[#282a35] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2f3240] transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next Month"
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#20222a] dark:hover:bg-[#282a35] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#2f3240] transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 4 Attendance Metrics Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-[#262832]">
          {/* Full Day Card */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#242630] flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-1">
                <Sun className="w-3 h-3" /> Full Day
              </span>
              <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                {monthlyStats.fullDaysCount} <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">Days</span>
              </div>
            </div>
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          </div>

          {/* Half Day Card */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#242630] flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1">
                <Sunset className="w-3 h-3" /> Half Day
              </span>
              <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono mt-0.5">
                {monthlyStats.halfDaysCount} <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">Days</span>
              </div>
            </div>
            <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
          </div>

          {/* Overtime Card */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#242630] flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-purple-600 dark:text-purple-400 tracking-wider flex items-center gap-1">
                <Zap className="w-3 h-3" /> Over Time
              </span>
              <div className="text-base sm:text-lg font-bold text-purple-700 dark:text-purple-300 font-mono mt-0.5">
                {Number.isInteger(monthlyStats.otHoursCount) ? monthlyStats.otHoursCount : monthlyStats.otHoursCount.toFixed(1)}{" "}
                <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">Shifts</span>
              </div>
            </div>
            <div className="w-2.5 h-2.5 rounded-full bg-purple-500" />
          </div>

          {/* Absent Card */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#242630] flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 tracking-wider flex items-center gap-1">
                <XCircle className="w-3 h-3" /> Absent
              </span>
              <div className="text-base sm:text-lg font-bold text-rose-700 dark:text-rose-300 font-mono mt-0.5">
                {monthlyStats.absentCount} <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">Days</span>
              </div>
            </div>
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500" />
          </div>
        </div>
      </div>

      {/* 2. Visual Calendar Grid */}
      <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#262832] shadow-xs select-none">
        {/* Day of Week Headers */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center">
          {DAY_LABELS.map((day, idx) => (
            <div
              key={day}
              className={`text-[11px] sm:text-xs font-bold py-1 ${
                idx === 0 || idx === 6 ? "text-amber-600 dark:text-amber-400" : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {day}
            </div>
          ))}
        </div>

        {/* Days Grid Cells */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {calendarGrid.map((cell) => {
            const isSelected = cell.dateStr === selectedDateStr;
            const { status, otHours, label } = cell.statusInfo;
            const hasAtt = status !== "none" && status !== "payment_only";

            // Determine styling based on the 4 attendance options
            let badgeBg = "bg-slate-50 dark:bg-[#14151a] border-slate-200 dark:border-[#22242e] hover:bg-slate-100 dark:hover:bg-[#1e2028]";
            let dotColor = "";
            let textColor = "text-slate-800 dark:text-slate-300";

            if (status === "full_day") {
              badgeBg = isSelected
                ? "bg-emerald-500/25 border-emerald-500 shadow-sm ring-2 ring-emerald-500/60"
                : "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/20";
              dotColor = "bg-emerald-500";
              textColor = "text-emerald-700 dark:text-emerald-300 font-bold";
            } else if (status === "half_day") {
              badgeBg = isSelected
                ? "bg-amber-500/25 border-amber-500 shadow-sm ring-2 ring-amber-500/60"
                : "bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-500/20";
              dotColor = "bg-amber-500";
              textColor = "text-amber-700 dark:text-amber-300 font-bold";
            } else if (status === "overtime") {
              badgeBg = isSelected
                ? "bg-purple-500/25 border-purple-500 shadow-sm ring-2 ring-purple-500/60"
                : "bg-purple-50 dark:bg-purple-500/10 border-purple-300 dark:border-purple-500/30 hover:bg-purple-100 dark:hover:bg-purple-500/20";
              dotColor = "bg-purple-500";
              textColor = "text-purple-700 dark:text-purple-300 font-bold";
            } else if (status === "absent") {
              badgeBg = isSelected
                ? "bg-rose-500/25 border-rose-500 shadow-sm ring-2 ring-rose-500/60"
                : "bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/20";
              dotColor = "bg-rose-500";
              textColor = "text-rose-700 dark:text-rose-300 font-bold";
            } else if (isSelected) {
              badgeBg = "bg-blue-50 dark:bg-[#242732] border-blue-500 ring-2 ring-blue-500/50";
            }

            const handleClickDate = () => {
              if (selectedDateStr === cell.dateStr) {
                // Clicking already selected date deselects it and shows all dates list
                setSelectedDateStr(null);
                return;
              }
              setSelectedDateStr(cell.dateStr);
              if (!cell.isCurrentMonth) {
                const [y, m] = cell.dateStr.split("-").map(Number);
                setViewDate(new Date(y, m - 1, 1));
              }
              if (!hasAtt) {
                onAddAttendanceForDate(cell.dateStr);
              }
            };

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={handleClickDate}
                title={!hasAtt ? `Click to mark attendance for ${cell.dateStr}` : `View attendance for ${cell.dateStr}`}
                className={`min-h-[58px] sm:min-h-[72px] p-1 sm:p-1.5 rounded-xl flex flex-col justify-between transition-all text-left relative group border cursor-pointer ${
                  !cell.isCurrentMonth ? "opacity-30 bg-slate-100 dark:bg-[#121317] border-transparent" : badgeBg
                }`}
              >
                {/* Top: Day Number & Attendance Marker */}
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`text-xs sm:text-sm font-semibold rounded-md px-1 ${
                      cell.isToday
                        ? "bg-blue-600 text-white font-bold"
                        : textColor
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {/* Marker Dot */}
                  {dotColor && (
                    <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                  )}
                </div>

                {/* Bottom: Attendance Status Tag */}
                <div className="w-full mt-1">
                  {status === "full_day" && (
                    <span className="text-[8px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold block truncate">
                      ✓ Full
                    </span>
                  )}
                  {status === "half_day" && (
                    <span className="text-[8px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold block truncate">
                      ½ Half
                    </span>
                  )}
                  {status === "overtime" && (
                    <span className="text-[8px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold block truncate">
                      {formatOtCellTag(otHours)}
                    </span>
                  )}
                  {status === "absent" && (
                    <span className="text-[8px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold block truncate">
                      ✕ Absent
                    </span>
                  )}
                  {!hasAtt && (
                    <span className="text-[9px] text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 font-medium transition-colors hidden sm:inline">
                      + Add
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* 4-Option Visual Legend */}
        <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-[#262832] text-[10px] sm:text-xs text-slate-600 dark:text-slate-400 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-slate-700 dark:text-slate-300 font-medium">Full Day</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span className="text-slate-700 dark:text-slate-300 font-medium">Half Day</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
            <span className="text-slate-700 dark:text-slate-300 font-medium">Over Time (OT)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <span className="text-slate-700 dark:text-slate-300 font-medium">Absent</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-blue-600 inline-block" />
            <span className="text-slate-700 dark:text-slate-300 font-medium">Today</span>
          </div>
        </div>
      </div>

      {/* 3. Selected Day Inspector OR All Dates List (when none selected) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#282a35] shadow-xs space-y-3">
        {selectedDateStr ? (
          /* ============================================================== */
          /* MODE A: A SPECIFIC DATE IS SELECTED                            */
          /* ============================================================== */
          <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Selected Date Inspector
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDateStr(null)}
                    className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    (View All Dates)
                  </button>
                </div>
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                  <button
                    type="button"
                    onClick={handlePrevDay}
                    title="Previous Day"
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#20222a] text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors border border-slate-200/60 dark:border-[#2d303c]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span>{selectedDateFormatted}</span>
                  <button
                    type="button"
                    onClick={handleNextDay}
                    title="Next Day"
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#20222a] text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors border border-slate-200/60 dark:border-[#2d303c]"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  {selectedDateStr === todayDateStr && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold border border-blue-500/30">
                      Today
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedDateStr(null)}
                  className="rounded-xl border-slate-200 dark:border-[#2d303c] text-xs font-semibold h-8 px-2.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#20222a]"
                >
                  Show All Dates
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onAddAttendanceForDate(selectedDateStr || "")}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-8 px-3 shadow-sm flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{selectedEntries.length > 0 ? "+ Add Site / OT" : "+ Mark Attendance"}</span>
                </Button>
              </div>
            </div>

            {/* Detailed Entries for Selected Day */}
            {selectedEntries.length > 0 ? (
              <div className="space-y-2 pt-1">
                {selectedEntries.map((entry, idx) => {
                  const tach = Number(entry.tach);
                  const ot = Number(entry.ot) || 0;
                  const wage = Number(entry.amount_paid ?? entry.amount) || 0;
                  const isPaymentOnly =
                    entry.attendance_status === "payment_only" ||
                    (tach === 0 && ot === 0 && wage > 0);
                  const isAbsent =
                    !isPaymentOnly &&
                    (entry.attendance_status === "absent" ||
                      (tach === 0 && ot === 0 && wage === 0));

                  const displaySite =
                    entry.project_name &&
                    entry.project_name !== "Site" &&
                    entry.project_name !== "Direct Wage" &&
                    entry.project_name !== "General Wage Settlement"
                      ? entry.project_name
                      : isPaymentOnly
                      ? "Direct Wage Payout"
                      : "General Electrical Work";

                  return (
                    <div
                      key={entry.id || idx}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 shadow-2xs transition-all ${
                        isPaymentOnly
                          ? "bg-blue-50/60 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30"
                          : isAbsent
                          ? "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200"
                          : ot > 0
                          ? "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/30"
                          : tach === 0.5
                          ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30"
                          : "bg-slate-50 dark:bg-[#14151a] border-slate-200 dark:border-[#2d303c]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                            isPaymentOnly
                              ? "bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/30"
                              : isAbsent
                              ? "bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30"
                              : displaySite.includes("Workshop") || displaySite.includes("Shop")
                              ? "bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"
                              : ot > 0
                              ? "bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-500/30"
                              : tach === 0.5
                              ? "bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"
                              : "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
                          }`}
                        >
                          {isPaymentOnly ? (
                            <Wallet className="w-5 h-5" />
                          ) : isAbsent ? (
                            <XCircle className="w-5 h-5" />
                          ) : displaySite.includes("Workshop") || displaySite.includes("Shop") ? (
                            <Wrench className="w-5 h-5" />
                          ) : ot > 0 ? (
                            <Zap className="w-5 h-5" />
                          ) : tach === 0.5 ? (
                            <Sunset className="w-5 h-5" />
                          ) : (
                            <Sun className="w-5 h-5" />
                          )}
                        </div>

                        <div className="min-w-0">
                          {/* Prominent Site / Duty Display */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {isPaymentOnly ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Wallet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  Direct Wage Payout <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">(No Site)</span>
                                </span>
                              </div>
                            ) : isAbsent ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  Absent / Leave
                                </span>
                              </div>
                            ) : displaySite.includes("Workshop") || displaySite.includes("Shop") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : displaySite.includes("Maintenance") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : displaySite.includes("General") || displaySite.includes("No Specific") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Site:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            )}

                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                                isPaymentOnly
                                  ? "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30"
                                  : isAbsent
                                  ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                                  : ot > 0
                                  ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30"
                                  : tach === 0.5
                                  ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                                  : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                              }`}
                            >
                              {isPaymentOnly
                                ? "Payment"
                                : isAbsent
                                ? "Absent"
                                : ot > 0
                                ? `OT (${formatOtTachShort(ot)})`
                                : tach === 0.5
                                ? "Half Day"
                                : "Full Day"}
                            </span>
                          </div>

                          {/* Shift & Wage Details */}
                          {isPaymentOnly ? (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                                Paid: ₹{wage.toLocaleString("en-IN")}
                              </span>
                              {entry.payment_method && (
                                <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  {entry.payment_method}
                                </span>
                              )}
                              {entry.notes && (
                                <span className="truncate text-slate-500 text-[10px]">
                                  • {entry.notes}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                              {!isAbsent && (
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  Shift: {entry.tach || "1"} Day
                                </span>
                              )}
                              {ot > 0 && (
                                <span className="text-purple-600 dark:text-purple-400 font-semibold">
                                  • {formatOtTachShort(ot)} Overtime
                                </span>
                              )}
                              {wage > 0 && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                                  • Wage Paid: ₹{wage.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isPaymentOnly && (
                          <button
                            type="button"
                            onClick={() => onAddAttendanceForDate(selectedDateStr || "", entry)}
                            title="Edit this site record"
                            className="p-1.5 text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 rounded-lg transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteEntry && (
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id, wage)}
                            title="Delete this attendance record"
                            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#22242e] text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No attendance logged for {selectedDateFormatted}.
                </p>
                <div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onAddAttendanceForDate(selectedDateStr)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-8 px-3 shadow-sm inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Mark Attendance</span>
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          /* ============================================================== */
          /* MODE B: NO ONE SELECTED -> ALL DATES LIST DISPLAYED            */
          /* ============================================================== */
          <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    All Work Dates Log
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold border border-emerald-500/30">
                    {currentMonthEntries.length} Records in {MONTH_NAMES[viewMonth]}
                  </span>
                </div>
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  All Logged Dates &amp; Work Sites
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Showing all sites and work dates. Tap any date on the calendar or record below to inspect.
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => onAddAttendanceForDate(todayDateStr)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-8 px-3 shadow-sm flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Mark Attendance</span>
              </Button>
            </div>

            {/* List of All Recorded Dates */}
            {currentMonthEntries.length > 0 ? (
              <div className="space-y-2 pt-1 max-h-[460px] overflow-y-auto pr-0.5">
                {currentMonthEntries.map((entry, idx) => {
                  const tach = Number(entry.tach);
                  const ot = Number(entry.ot) || 0;
                  const wage = Number(entry.amount_paid ?? entry.amount) || 0;
                  const isPaymentOnly =
                    entry.attendance_status === "payment_only" ||
                    (tach === 0 && ot === 0 && wage > 0);
                  const isAbsent =
                    !isPaymentOnly &&
                    (entry.attendance_status === "absent" ||
                      (tach === 0 && ot === 0 && wage === 0));

                  const displaySite =
                    entry.project_name &&
                    entry.project_name !== "Site" &&
                    entry.project_name !== "Direct Wage" &&
                    entry.project_name !== "General Wage Settlement"
                      ? entry.project_name
                      : isPaymentOnly
                      ? "Direct Wage Payout"
                      : "General Electrical Work";

                  return (
                    <div
                      key={entry.id || idx}
                      onClick={() => entry.date && setSelectedDateStr(entry.date.split("T")[0])}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 shadow-2xs transition-all cursor-pointer hover:border-emerald-500/50 ${
                        isPaymentOnly
                          ? "bg-blue-50/60 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30"
                          : isAbsent
                          ? "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30"
                          : ot > 0
                          ? "bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/30"
                          : tach === 0.5
                          ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30"
                          : "bg-slate-50 dark:bg-[#14151a] border-slate-200 dark:border-[#2d303c]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Date badge */}
                        <div className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#20222a] border border-slate-200 dark:border-[#2d303c] text-center shrink-0 min-w-[70px]">
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 block whitespace-nowrap">
                            {formatDateBadge(entry.date)}
                          </span>
                        </div>

                        <div className="min-w-0">
                          {/* Prominent Site / Duty Display */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {isPaymentOnly ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Wallet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  Direct Wage Payout <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">(No Site)</span>
                                </span>
                              </div>
                            ) : isAbsent ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  Absent / Leave
                                </span>
                              </div>
                            ) : displaySite.includes("Workshop") || displaySite.includes("Shop") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Wrench className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : displaySite.includes("Maintenance") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : displaySite.includes("General") || displaySite.includes("No Specific") ? (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Duty:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Site:</span>
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {displaySite}
                                </span>
                              </div>
                            )}

                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                                isPaymentOnly
                                  ? "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30"
                                  : isAbsent
                                  ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                                  : ot > 0
                                  ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30"
                                  : tach === 0.5
                                  ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                                  : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                              }`}
                            >
                              {isPaymentOnly
                                ? "Payment"
                                : isAbsent
                                ? "Absent"
                                : ot > 0
                                ? `OT (${formatOtTachShort(ot)})`
                                : tach === 0.5
                                ? "Half Day"
                                : "Full Day"}
                            </span>
                          </div>

                          {/* Shift & wage info */}
                          {isPaymentOnly ? (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                                Paid: ₹{wage.toLocaleString("en-IN")}
                              </span>
                              {entry.payment_method && (
                                <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                  {entry.payment_method}
                                </span>
                              )}
                              {entry.notes && (
                                <span className="truncate text-slate-500 text-[10px]">
                                  • {entry.notes}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                              {!isAbsent && (
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  Shift: {entry.tach || "1"} Day
                                </span>
                              )}
                              {ot > 0 && (
                                <span className="text-purple-600 dark:text-purple-400 font-semibold">
                                  • {formatOtTachShort(ot)} Overtime
                                </span>
                              )}
                              {wage > 0 && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                                  • Wage Paid: ₹{wage.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isPaymentOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (entry.date) {
                                onAddAttendanceForDate(entry.date.split("T")[0], entry);
                              }
                            }}
                            title="Edit this site record"
                            className="p-1.5 text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 rounded-lg transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteEntry && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteEntry(entry.id, wage);
                            }}
                            title="Delete this attendance record"
                            className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-[#22242e] text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No attendance logged yet for {MONTH_NAMES[viewMonth]} {viewYear}.
                </p>
                <div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onAddAttendanceForDate(todayDateStr)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-8 px-3 shadow-sm inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Mark Attendance</span>
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
