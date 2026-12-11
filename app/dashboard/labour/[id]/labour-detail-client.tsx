"use client";

import React, { useEffect, useState, useTransition, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Plus,
  Trash2,
  Calendar,
  IndianRupee,
  Building2,
  CheckCircle2,
  FileText,
  Wallet,
  Info,
  X,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Labour, LabourEntry } from "@/lib/types/labour";
import { HeaderSlot } from "@/components/header-context";
import { LabourAttendanceCalendar } from "@/components/labour-attendance-calendar";
import { MarkAttendanceModal, AttendanceOption } from "@/components/mark-attendance-modal";
import { LabourPaymentModal } from "@/components/labour-payment-modal";
import {
  getLabourBundleAction,
  createLabourEntryAction,
  deleteLabourEntryAction,
} from "../actions";
import { ProjectRecord } from "@/app/dashboard/projects/actions";

function getDayName(dateString: string): string {
  if (!dateString) return "";
  const parts = dateString.split("-").map(Number);
  if (parts.length < 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) {
    return "";
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString("en-US", { weekday: "short" });
}

function formatDateHeader(dateStr?: string): string {
  if (!dateStr) return "Recent";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (d.toDateString() === today.toDateString()) {
      return "Today";
    }
    if (d.toDateString() === yesterday.toDateString()) {
      return "Yesterday";
    }
    return d.toLocaleDateString("en-IN", {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export interface LabourDetailClientProps {
  id: string;
  initialWorker: Labour;
  initialEntries: LabourEntry[];
  initialProjects: ProjectRecord[];
}

export function LabourDetailClient({
  id,
  initialWorker,
  initialEntries,
  initialProjects,
}: LabourDetailClientProps) {
  const router = useRouter();

  const [worker, setWorker] = useState<Labour>(initialWorker);
  const [entries, setEntries] = useState<LabourEntry[]>(initialEntries);
  const [projects, setProjects] = useState<ProjectRecord[]>(initialProjects);
  const [activeSection, setActiveSection] = useState<"attendance" | "payments">("attendance");

  // Modals state
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [entryToEdit, setEntryToEdit] = useState<LabourEntry | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);
  const [attendanceInitialDate, setAttendanceInitialDate] = useState<string>(todayStr);

  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setWorker(initialWorker);
    setEntries(initialEntries);
    setProjects(initialProjects);
  }, [initialWorker, initialEntries, initialProjects]);

  const loadData = useCallback(async () => {
    try {
      const bundle = await getLabourBundleAction(id);
      if (bundle.worker) {
        setWorker(bundle.worker);
      }
      setEntries(bundle.entries);
      setProjects(bundle.projects);
    } catch (err) {
      console.error("Error refreshing worker data:", err);
    }
  }, [id]);

  // Open Attendance modal with preselected date and optional entry to edit
  const handleOpenMarkAttendance = (dateStr?: string, entry?: LabourEntry) => {
    if (dateStr) {
      setAttendanceInitialDate(dateStr);
    }
    setEntryToEdit(entry || null);
    setIsAttendanceModalOpen(true);
  };

  // Open Payment modal
  const handleOpenPayModal = () => {
    setIsPaymentModalOpen(true);
  };

  // 1. Attendance Saver (supports Full Day, Half Day, Over Time with hours, Absent)
  const handleSaveAttendance = async (attendanceData: {
    entryIdToUpdate?: string;
    type: AttendanceOption;
    date: string;
    projectId: string;
    projectName: string;
    tach: string;
    otHours: string;
    amount: number;
    attendance_status?: AttendanceOption;
  }) => {
    if (!worker) return;

    // Only delete existing record if explicitly updating that specific entry
    let entryToReplace: LabourEntry | undefined = undefined;
    if (attendanceData.entryIdToUpdate) {
      entryToReplace = entries.find((e) => e.id === attendanceData.entryIdToUpdate);
      if (entryToReplace) {
        try {
          await deleteLabourEntryAction(entryToReplace.id);
        } catch (delErr) {
          console.error("Failed to replace old attendance entry:", delErr);
        }
      }
    }

    // Use passed projectId if valid UUID, or fallback to first available project to satisfy database not-null constraint
    const isProjectIdValid =
      typeof attendanceData.projectId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attendanceData.projectId.trim());

    const targetProjectId = isProjectIdValid
      ? attendanceData.projectId
      : projects && projects.length > 0
      ? projects[0].id
      : "";

    const res = await createLabourEntryAction({
      worker_id: worker.id,
      project_id: targetProjectId,
      project_name: attendanceData.projectName,
      date: attendanceData.date,
      day: getDayName(attendanceData.date),
      tach: attendanceData.tach,
      ot: attendanceData.otHours,
      amount_paid: attendanceData.amount,
      amount: attendanceData.amount,
      attendance_status: attendanceData.attendance_status || attendanceData.type,
    });

    if (res.error) {
      throw new Error(res.error);
    } else if (res.data) {
      setEntries((prev) => {
        const remaining = entryToReplace
          ? prev.filter((item) => item.id !== entryToReplace.id)
          : prev;
        return [res.data!, ...remaining];
      });
      loadData();
    }
  };

  // 2. Wage Payment Saver (dedicated payment to labour)
  const handleSavePayment = async (paymentData: {
    amount: number;
    balanceAmount?: number;
    date: string;
    projectId?: string;
    projectName?: string;
    paymentMethod: string;
    notes?: string;
  }) => {
    if (!worker) return;

    // Use passed projectId or fallback to first available project to satisfy database not-null constraint
    const targetProjectId =
      paymentData.projectId ||
      (projects && projects.length > 0 ? projects[0].id : "");

    const res = await createLabourEntryAction({
      worker_id: worker.id,
      project_id: targetProjectId,
      project_name: "Direct Wage",
      date: paymentData.date,
      day: getDayName(paymentData.date),
      tach: "0",
      ot: "0",
      amount_paid: paymentData.amount,
      amount: paymentData.amount,
      balance_amount: paymentData.balanceAmount || 0,
      notes: paymentData.notes,
      payment_method: paymentData.paymentMethod,
      attendance_status: "payment_only",
    });

    if (res.error) {
      throw new Error(res.error);
    } else if (res.data) {
      setEntries((prev) => [res.data!, ...prev]);
      loadData();
    }
  };

  const handleDeleteEntry = (entryId: string, amount: number) => {
    if (!confirm(`Delete this record${amount > 0 ? ` of ₹${amount}` : ""}?`)) return;
    startTransition(async () => {
      setEntries((prev) => prev.filter((item) => item.id !== entryId));
      await deleteLabourEntryAction(entryId);
    });
  };

  // Group payment entries chronologically for Payment feed
  const paymentEntries = useMemo(() => {
    return entries.filter(
      (e) =>
        (Number(e.amount_paid ?? e.amount) || 0) > 0 ||
        (Number(e.balance_amount) || 0) > 0 ||
        e.attendance_status === "payment_only"
    );
  }, [entries]);

  const groupedPaymentEntries = useMemo(() => {
    const sorted = [...paymentEntries].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const groups: { header: string; items: LabourEntry[] }[] = [];
    let currentHeader = "";
    let currentItems: LabourEntry[] = [];

    for (const item of sorted) {
      const header = formatDateHeader(item.date);
      if (header !== currentHeader) {
        if (currentItems.length > 0) {
          groups.push({ header: currentHeader, items: currentItems });
        }
        currentHeader = header;
        currentItems = [item];
      } else {
        currentItems.push(item);
      }
    }

    if (currentItems.length > 0) {
      groups.push({ header: currentHeader, items: currentItems });
    }

    return groups;
  }, [paymentEntries]);

  const totalWages = entries.reduce(
    (sum, e) => sum + (Number(e.amount_paid ?? e.amount) || 0),
    0
  );
  const totalBalance = entries.reduce(
    (sum, e) => sum + (Number(e.balance_amount) || 0),
    0
  );
  const attendanceDaysCount = entries.reduce((sum, e) => {
    if (e.attendance_status === "absent" || e.attendance_status === "payment_only") {
      return sum;
    }
    return sum + (Number(e.tach) || 0);
  }, 0);
  const totalOtShifts = entries.reduce((sum, e) => {
    if (e.attendance_status === "absent" || e.attendance_status === "payment_only") {
      return sum;
    }
    return sum + (Number(e.ot) || 0);
  }, 0);
  const formattedTotalWork = Number.isInteger(attendanceDaysCount)
    ? String(attendanceDaysCount)
    : attendanceDaysCount.toFixed(1);
  const formattedTotalOt = Number.isInteger(totalOtShifts)
    ? String(totalOtShifts)
    : totalOtShifts.toFixed(1);
  const workerInitial = worker.name ? worker.name.trim().charAt(0).toUpperCase() : "W";
  const phoneDigits = worker.phone ? worker.phone.replace(/[^0-9+]/g, "") : "";

  return (
    <div className="max-w-4xl lg:max-w-5xl mx-auto flex flex-col relative pb-8 md:pb-6 select-none">
      {/* 1. Details injected into Navbar itself */}
      <HeaderSlot>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {/* Back button */}
          <Link
            href="/dashboard/labour"
            aria-label="Back to Labour"
            className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          {/* Worker Avatar Circle */}
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-orange-600 text-white font-bold flex items-center justify-center text-base sm:text-lg shadow-sm shrink-0">
            {workerInitial}
          </div>

          {/* Worker Info */}
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate leading-tight">
              {worker.name}
            </h2>
            <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5 font-medium leading-none mt-0.5">
              {worker.phone && <span>{worker.phone}</span>}
              {worker.place && <span>• {worker.place}</span>}
            </div>
          </div>
        </div>

        {/* Right Action Icons: Section Toggle, Call, Details */}
        <div className="flex items-center gap-1.5 shrink-0">
          {phoneDigits && (
            <a
              href={`tel:${phoneDigits}`}
              title="Call Worker"
              className="p-2 rounded-full text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Phone className="w-4 h-4 sm:w-5 sm:h-5" />
            </a>
          )}

          {activeSection === "payments" ? (
            <button
              type="button"
              onClick={() => setActiveSection("attendance")}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-100 dark:bg-[#1e2025] hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-[#2e323b] text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors shadow-sm"
              title="Switch to Attendance Section"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Attendance</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSection("payments")}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-100 dark:bg-[#1e2025] hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-[#2e323b] text-xs font-bold text-blue-600 dark:text-[#8ab4f8] hover:text-blue-700 dark:hover:text-blue-200 transition-colors shadow-sm"
              title="Switch to Payments Section"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Payments</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsDetailsOpen(true)}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full bg-slate-100 dark:bg-[#1e2025] hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-300 dark:border-[#2e323b] text-xs font-bold text-blue-600 dark:text-[#8ab4f8] hover:text-blue-700 dark:hover:text-blue-200 transition-colors shadow-sm"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Details</span>
          </button>
        </div>
      </HeaderSlot>

      {/* 2. Top Summary Banner with Quick Actions */}
      <div className="mt-2 mb-5 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#282a33] flex items-center justify-between gap-3 shadow-xs flex-wrap sm:flex-nowrap">
        <div className="flex items-center gap-4 sm:gap-6 flex-wrap">
          {/* Attendance metric */}
          <button
            type="button"
            onClick={() => setActiveSection("attendance")}
            className="text-left group cursor-pointer"
          >
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider block">
              Attendance
            </span>
            <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 font-mono transition-colors flex items-baseline gap-1.5 flex-wrap">
              <span>{formattedTotalWork} <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">Shifts</span></span>
              {totalOtShifts > 0 && (
                <span className="text-xs font-bold text-purple-600 dark:text-purple-400">
                  +{formattedTotalOt} OT
                </span>
              )}
            </div>
          </button>

          <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

          {/* Wages metric */}
          <button
            type="button"
            onClick={() => setActiveSection("payments")}
            className="text-left group cursor-pointer"
          >
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider block">
              Total Wages Paid
            </span>
            <div className="text-sm sm:text-base font-bold text-emerald-600 dark:text-emerald-400 group-hover:text-emerald-500 font-mono transition-colors">
              ₹{totalWages.toLocaleString("en-IN")}
            </div>
          </button>

          {totalBalance > 0 && (
            <>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
              <button
                type="button"
                onClick={() => setActiveSection("payments")}
                className="text-left group cursor-pointer"
              >
                <span className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider block">
                  Pending Balance
                </span>
                <div className="text-sm sm:text-base font-bold text-amber-600 dark:text-amber-400 group-hover:text-amber-500 font-mono transition-colors">
                  ₹{totalBalance.toLocaleString("en-IN")}
                </div>
              </button>
            </>
          )}
        </div>

        {/* Quick Top Actions */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-800/80">
          <Button
            type="button"
            size="sm"
            onClick={() => handleOpenMarkAttendance()}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-8 px-3 shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Mark Attendance</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleOpenPayModal}
            className="rounded-xl bg-[#1a73e8] hover:bg-[#1557bf] text-white font-bold text-xs h-8 px-3 shadow-sm flex items-center gap-1.5"
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Pay Wage</span>
          </Button>
        </div>
      </div>

      {/* 3. Dedicated Section Switcher Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#181a20] border border-slate-200 dark:border-[#282a33] rounded-2xl mb-4 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveSection("attendance")}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            activeSection === "attendance"
              ? "bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 shadow-xs border border-emerald-500/30 font-extrabold"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Attendance &amp; Shifts</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 dark:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
            {attendanceDaysCount} Days
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection("payments")}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
            activeSection === "payments"
              ? "bg-white dark:bg-[#1a73e8]/20 text-blue-700 dark:text-[#8ab4f8] shadow-xs border border-blue-500/30 font-extrabold"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          <IndianRupee className="w-4 h-4" />
          <span>Payments to Labour</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 dark:bg-[#1a73e8]/30 text-blue-700 dark:text-blue-300 font-mono font-bold">
            ₹{totalWages.toLocaleString("en-IN")}
          </span>
          {totalBalance > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 font-mono font-bold">
              Bal: ₹{totalBalance.toLocaleString("en-IN")}
            </span>
          )}
        </button>
      </div>

      {/* 4. SECTION 1: ATTENDANCE */}
      {activeSection === "attendance" ? (
        <div className="flex-1 pb-24 space-y-4">
          <LabourAttendanceCalendar
            entries={entries}
            workerName={worker.name}
            onAddAttendanceForDate={handleOpenMarkAttendance}
            onDeleteEntry={handleDeleteEntry}
          />
        </div>
      ) : (
        /* 5. SECTION 2: PAYMENTS TO LABOUR */
        <div className="flex-1 space-y-4 pb-24">
          {/* Payment Section Header Card */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#262832] flex items-center justify-between gap-3 shadow-xs flex-wrap sm:flex-nowrap">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Payment History &amp; Ledger
              </span>
              <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Wages paid to {worker.name}
              </h4>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={handleOpenPayModal}
              className="rounded-xl bg-[#1a73e8] hover:bg-[#1557bf] text-white font-bold text-xs h-8 px-3 shadow-sm flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </Button>
          </div>

          {/* Payment Feed */}
          {paymentEntries.length === 0 ? (
            <div className="text-center py-16 px-4 space-y-3 bg-white dark:bg-[#181a20] rounded-2xl border border-slate-200 dark:border-[#262832]">
              <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-[#292c36] flex items-center justify-center mx-auto text-slate-500">
                <IndianRupee className="w-8 h-8 stroke-[1.5]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">No payment records yet</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                Tap &quot;Record Payment&quot; below to log wage payouts, cash disbursements, or UPI transfers.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={handleOpenPayModal}
                className="rounded-xl bg-[#1a73e8] hover:bg-[#1557bf] text-white text-xs font-bold"
              >
                + Record First Payment
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedPaymentEntries.map((group, groupIdx) => (
                <div key={`group-${groupIdx}`} className="space-y-3">
                  {/* Date Header Divider */}
                  <div className="flex items-center justify-center py-1">
                    <div className="px-3 py-1 rounded-full bg-slate-100 dark:bg-[#18191f] border border-slate-200 dark:border-[#262832] text-[10px] font-semibold text-slate-600 dark:text-slate-300 tracking-tight shadow-xs">
                      {group.header}
                    </div>
                  </div>

                  {/* Payment Cards */}
                  <div className="space-y-3">
                    {group.items.map((entry) => {
                      const amt = Number(entry.amount_paid ?? entry.amount) || 0;
                      const bal = Number(entry.balance_amount) || 0;

                      return (
                        <div key={entry.id} className="flex justify-end ml-2 sm:ml-12">
                          <div className="w-full max-w-md rounded-2xl sm:rounded-3xl bg-white dark:bg-[#181a20] border border-slate-200 dark:border-[#282a35] p-4 text-slate-900 dark:text-white shadow-xs hover:border-emerald-500/40 dark:hover:border-emerald-500/40 transition-all space-y-2.5">
                            {/* Card Header: Title and Delete Button */}
                            <div className="flex items-center justify-between text-xs pb-1.5 border-b border-slate-100 dark:border-[#262832]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  Payment to {worker.name}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(entry.id, amt)}
                                title="Delete payment"
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Big Amount and Date */}
                            <div className="flex items-baseline justify-between flex-wrap gap-2">
                              <div>
                                <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400 tracking-tight">
                                  ₹{amt.toLocaleString("en-IN")}
                                </span>
                                {bal > 0 && (
                                  <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300 font-bold mt-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 inline-flex items-center gap-1">
                                    <span>Pending Balance:</span>
                                    <span>₹{bal.toLocaleString("en-IN")}</span>
                                  </div>
                                )}
                              </div>
                              <span className="text-xs text-slate-600 dark:text-slate-300 font-mono font-semibold">
                                {entry.day} • {entry.date}
                              </span>
                            </div>

                            {/* Note / Reference */}
                            {entry.notes && (
                              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#14151a] border border-slate-200/80 dark:border-[#262832] text-xs">
                                <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                <div className="leading-relaxed break-words text-slate-700 dark:text-slate-200">
                                  <span className="font-semibold text-slate-900 dark:text-white">Note: </span>
                                  <span>{entry.notes}</span>
                                </div>
                              </div>
                            )}

                            {/* Footer: Project (if set) and Payment Mode */}
                            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-[#262832]">
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                {entry.project_name &&
                                entry.project_name !== "Site" &&
                                entry.project_name !== "Direct Wage" &&
                                entry.project_name !== "General Wage Settlement" &&
                                entry.attendance_status !== "payment_only" ? (
                                  <>
                                    <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                    <span className="truncate text-slate-600 dark:text-slate-400 font-medium">
                                      {entry.project_name}
                                    </span>
                                  </>
                                ) : (
                                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium text-[11px]">
                                    <Wallet className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400 shrink-0" />
                                    <span>Direct Wage Payment</span>
                                  </div>
                                )}
                              </div>

                              <span className="text-[10px] uppercase font-mono font-bold px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                                {entry.payment_method || "Cash"}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. Sticky Bottom Action Controls */}
      <div className="fixed bottom-0 left-0 right-0 z-30 p-3 bg-gradient-to-t from-slate-950 via-slate-950/95 to-transparent pointer-events-none">
        <div className="max-w-2xl mx-auto pointer-events-auto flex items-center gap-2 p-2 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-2xl backdrop-blur-md">
          {/* Action 1: Mark Attendance (Calendar Day Status) */}
          <button
            type="button"
            onClick={() => handleOpenMarkAttendance()}
            className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black text-xs sm:text-sm tracking-wide shadow-lg shadow-emerald-900/30 active:scale-98 transition-all flex items-center justify-center gap-2"
          >
            <Calendar className="w-4 h-4" />
            <span>ATTENDANCE</span>
          </button>

          {/* Action 2: Record Payment (Direct Wage Cash/UPI) */}
          <button
            type="button"
            onClick={handleOpenPayModal}
            className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 text-white font-black text-xs sm:text-sm tracking-wide shadow-lg shadow-blue-900/30 active:scale-98 transition-all flex items-center justify-center gap-2"
          >
            <IndianRupee className="w-4 h-4" />
            <span>PAY WAGE</span>
          </button>

          {/* Quick Call */}
          {phoneDigits && (
            <a
              href={`tel:${phoneDigits}`}
              title="Call Worker"
              className="p-2.5 rounded-full bg-[#1e2025] hover:bg-slate-800 text-slate-200 border border-[#2d313b] shrink-0 active:scale-95 transition-all flex items-center justify-center"
            >
              <Phone className="w-4 h-4 text-emerald-400" />
            </a>
          )}
        </div>
      </div>

      {/* 7. Dedicated Mark Attendance Modal */}
      <MarkAttendanceModal
        isOpen={isAttendanceModalOpen}
        onClose={() => {
          setIsAttendanceModalOpen(false);
          setEntryToEdit(null);
        }}
        worker={worker}
        projects={projects}
        initialDate={attendanceInitialDate}
        entries={entries}
        entryToEdit={entryToEdit}
        onSaveAttendance={handleSaveAttendance}
      />

      {/* 8. Dedicated Pay Labour Modal */}
      <LabourPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        worker={worker}
        projects={projects}
        onSavePayment={handleSavePayment}
      />

      {/* 6. Details Drawer */}
      {isDetailsOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex flex-col justify-end animate-in fade-in duration-200"
          onClick={() => setIsDetailsOpen(false)}
        >
          <div
            className="bg-[#181a20] border-t border-[#2a2d36] rounded-t-3xl p-5 space-y-4 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-250 shadow-2xl max-w-lg w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#282b35]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-orange-600 text-white font-bold flex items-center justify-center text-lg">
                  {workerInitial}
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">{worker.name}</h3>
                  <p className="text-xs text-slate-400">Worker Profile &amp; Contact</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-white bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#111216] border border-[#24262f] text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Phone
                </span>
                <span className="font-mono text-slate-200">{worker.phone}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Place / Location
                </span>
                <span className="font-semibold text-white">{worker.place}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Total Days Worked
                </span>
                <span className="font-mono text-slate-200">{formattedTotalWork} Shifts</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Lifetime Wages Paid
                </span>
                <span className="font-bold text-emerald-400 font-mono">
                  ₹{totalWages.toLocaleString("en-IN")}
                </span>
              </div>
              {totalBalance > 0 && (
                <div className="col-span-2 pt-2 border-t border-[#24262f] flex items-center justify-between">
                  <span className="text-amber-400 block text-[10px] uppercase font-bold">
                    Pending Balance Due
                  </span>
                  <span className="font-bold text-amber-400 font-mono text-sm">
                    ₹{totalBalance.toLocaleString("en-IN")}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                className="px-4 py-2 rounded-full bg-slate-800 text-xs font-bold text-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
