"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Zap,
  XCircle,
  Building2,
  IndianRupee,
  Loader2,
  AlertCircle,
  Sun,
  Sunset,
  Info,
} from "lucide-react";
import { Labour, LabourEntry } from "@/lib/types/labour";
import { ProjectRecord } from "@/app/dashboard/projects/actions";
import { Button } from "@/components/ui/button";

export type AttendanceOption = "full_day" | "half_day" | "overtime" | "absent";

interface MarkAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  worker: Labour;
  projects: ProjectRecord[];
  initialDate?: string;
  entries?: LabourEntry[];
  entryToEdit?: LabourEntry | null;
  onSaveAttendance: (attendanceData: {
    entryIdToUpdate?: string;
    type: AttendanceOption;
    date: string;
    projectId: string;
    projectName: string;
    tach: string;
    otHours: string;
    amount: number;
    attendance_status: AttendanceOption;
  }) => Promise<void>;
}

export function MarkAttendanceModal({
  isOpen,
  onClose,
  worker,
  projects,
  initialDate,
  entries,
  entryToEdit,
  onSaveAttendance,
}: MarkAttendanceModalProps) {
  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const [attendanceType, setAttendanceType] = useState<AttendanceOption>("full_day");
  const [date, setDate] = useState<string>(initialDate || todayStr);
  const [projectId, setProjectId] = useState<string>("");
  const [customSiteName, setCustomSiteName] = useState<string>("");
  const [otTach, setOtTach] = useState<"0.5" | "1">("0.5");
  const [includeFullShift, setIncludeFullShift] = useState<boolean>(true);
  const [amount, setAmount] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync date when initialDate or modal opens
  useEffect(() => {
    if (initialDate) {
      setDate(initialDate);
    } else {
      setDate(todayStr);
    }
  }, [initialDate, todayStr, isOpen]);

  // Entries already logged today (excluding pure payments)
  const existingDayEntries = useMemo(() => {
    if (!date || !entries) return [];
    return entries.filter(
      (e) => e.date?.split("T")[0] === date && e.attendance_status !== "payment_only"
    );
  }, [date, entries]);

  // When date changes (or modal opens), automatically configure inputs
  useEffect(() => {
    if (!isOpen || !date) return;

    if (entryToEdit) {
      // 1. Edit Mode: pre-fill the specific entry
      const existing = entryToEdit;
      const rawStatus = existing.attendance_status;
      if (
        rawStatus === "absent" ||
        rawStatus === "half_day" ||
        rawStatus === "overtime" ||
        rawStatus === "full_day"
      ) {
        setAttendanceType(rawStatus);
      } else {
        const tachNum = Number(existing.tach);
        const otNum = Number(existing.ot) || 0;
        if (otNum > 0) setAttendanceType("overtime");
        else if (tachNum === 0.5) setAttendanceType("half_day");
        else if (tachNum === 0) setAttendanceType("absent");
        else setAttendanceType("full_day");
      }

      // Check project matching
      const pName = (existing.project_name || "").trim();
      const registeredProj = projects.find(
        (p) =>
          p.id === existing.project_id &&
          (p.name.trim() === pName ||
            `${p.name.trim()}${p.place ? ` (${p.place.trim()})` : ""}` === pName)
      );

      if (pName === "General Work" || pName === "No Specific Site" || pName === "General Electrical Work") {
        setProjectId("non_client_none");
        setCustomSiteName("");
      } else if (pName.includes("Workshop") || pName.includes("Shop")) {
        setProjectId("non_client_workshop");
        setCustomSiteName("");
      } else if (pName.includes("Maintenance")) {
        setProjectId("non_client_maintenance");
        setCustomSiteName("");
      } else if (pName === "Other External Site") {
        setProjectId("non_client_custom");
        setCustomSiteName("");
      } else if (registeredProj) {
        setProjectId(registeredProj.id);
        setCustomSiteName("");
      } else if (
        pName &&
        pName !== "General Electrical Work" &&
        pName !== "Site" &&
        pName !== "Direct Wage" &&
        pName !== "Direct Wage Payout"
      ) {
        // It's a custom external site name
        setProjectId("non_client_custom");
        setCustomSiteName(pName);
      } else if (
        existing.project_id &&
        projects.some((p) => p.id === existing.project_id)
      ) {
        setProjectId(existing.project_id);
        setCustomSiteName("");
      } else if (projects.length > 0) {
        setProjectId(projects[0].id);
        setCustomSiteName("");
      }

      if (Number(existing.ot) > 0) {
        setOtTach(Number(existing.ot) >= 1 ? "1" : "0.5");
      } else {
        setOtTach("0.5");
      }
      setIncludeFullShift(existing.tach === "1" || Number(existing.tach) >= 1);
      const paid = Number(existing.amount_paid ?? existing.amount) || 0;
      setAmount(paid > 0 ? String(paid) : "");
    } else {
      // 2. Add New Record Mode
      // If the day already has an attendance record (e.g. Full Day at Site X),
      // default this new record to Overtime at a second site!
      const hasFullDayAlready = existingDayEntries.some(
        (e) => e.tach === "1" || Number(e.tach) >= 1
      );

      if (hasFullDayAlready) {
        setAttendanceType("overtime");
        setIncludeFullShift(false); // OT only at the second site!
        setOtTach("0.5");
      } else {
        setAttendanceType("full_day");
        setIncludeFullShift(true);
        setOtTach("0.5");
      }

      if (projects && projects.length > 0) {
        const usedProjId = existingDayEntries[0]?.project_id;
        const alternativeProj = projects.find((p) => p.id !== usedProjId);
        setProjectId(alternativeProj ? alternativeProj.id : projects[0].id);
      } else {
        setProjectId("");
      }
      setCustomSiteName("");
      setAmount("");
    }
  }, [date, isOpen, entryToEdit, existingDayEntries, projects]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!date) {
      setErrorMsg("Please select a date for attendance.");
      return;
    }

    setIsSaving(true);

    try {
      let finalProjectId = projectId;
      let projectName = "General Electrical Work";

      if (projectId === "non_client_none") {
        finalProjectId = "";
        projectName = "General Work";
      } else if (projectId === "non_client_workshop") {
        finalProjectId = "";
        projectName = "Workshop / Shop Duty";
      } else if (projectId === "non_client_maintenance") {
        finalProjectId = "";
        projectName = "General Maintenance";
      } else if (projectId === "non_client_custom") {
        finalProjectId = "";
        projectName = customSiteName.trim() || "Other External Site";
      } else {
        const selectedProj = projects.find((p) => p.id === projectId);
        if (selectedProj) {
          projectName = `${selectedProj.name}${selectedProj.place ? ` (${selectedProj.place})` : ""}`;
        }
      }

      let tachValue = "1";
      let otValue = "0";

      if (attendanceType === "full_day") {
        tachValue = "1";
        otValue = "0";
      } else if (attendanceType === "half_day") {
        tachValue = "0.5";
        otValue = "0";
      } else if (attendanceType === "overtime") {
        tachValue = includeFullShift ? "1" : "0";
        otValue = otTach;
      } else if (attendanceType === "absent") {
        tachValue = "0";
        otValue = "0";
      }

      const wageAmount = attendanceType === "absent" ? 0 : Number(amount) || 0;

      await onSaveAttendance({
        entryIdToUpdate: entryToEdit?.id,
        type: attendanceType,
        date,
        projectId: finalProjectId,
        projectName,
        tach: tachValue,
        otHours: otValue,
        amount: wageAmount,
        attendance_status: attendanceType,
      });

      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to record attendance.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#181a20] border-t sm:border border-[#2a2d36] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom sm:zoom-in-95 duration-200 shadow-2xl max-w-lg w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#282b35]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-lg shadow-sm">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base leading-tight">
                {entryToEdit
                  ? "Edit Work Record"
                  : existingDayEntries.length > 0
                  ? "+ Add Extra Site / OT"
                  : "Mark Attendance"}
              </h3>
              <p className="text-xs text-slate-400">
                Worker: <strong className="text-slate-200">{worker.name}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Banner: Adding extra entry to a date that already has entries */}
        {!entryToEdit && existingDayEntries.length > 0 && (
          <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-300 flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
            <div>
              <p className="font-semibold text-white">
                Adding extra shift / OT for this day
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Already logged today:{" "}
                {existingDayEntries.map((e, idx) => (
                  <span key={e.id} className="font-medium text-emerald-300">
                    {idx > 0 ? " • " : ""}
                    {e.project_name || "Site"} (
                    {e.attendance_status === "overtime"
                      ? `+${Number(e.ot) === 0.5 ? "Half Day" : Number(e.ot) === 1 ? "Full Day" : `${e.ot} Day`} OT`
                      : `${e.tach || 1} Shift`}
                    )
                  </span>
                ))}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Date Selection Row */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <CalendarIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span>Attendance Date</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="flex-1 px-3.5 py-2.5 bg-[#121317] border border-[#2d303a] rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
              <button
                type="button"
                onClick={() => setDate(todayStr)}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold transition-colors border ${
                  date === todayStr
                    ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                    : "bg-[#14151a] text-slate-400 border-[#2b2d38] hover:text-white"
                }`}
              >
                Today
              </button>
            </div>
          </div>

          {/* 2. THE 4 ATTENDANCE OPTIONS (Full Day, Half Day, Over Time, Absent) */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Select Attendance Option
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Option 1: Full Day */}
              <button
                type="button"
                onClick={() => setAttendanceType("full_day")}
                className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between min-h-[76px] relative ${
                  attendanceType === "full_day"
                    ? "bg-emerald-500/15 border-emerald-500 text-emerald-300 shadow-md ring-2 ring-emerald-500/40"
                    : "bg-[#14151a] border-[#262834] text-slate-300 hover:border-slate-700 hover:bg-[#1a1c24]"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <Sun className="w-4 h-4" />
                  </div>
                  {attendanceType === "full_day" && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-sm text-white">Full Day</div>
                  <div className="text-[11px] text-slate-400">1 Normal Shift</div>
                </div>
              </button>

              {/* Option 2: Half Day */}
              <button
                type="button"
                onClick={() => setAttendanceType("half_day")}
                className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between min-h-[76px] relative ${
                  attendanceType === "half_day"
                    ? "bg-amber-500/15 border-amber-500 text-amber-300 shadow-md ring-2 ring-amber-500/40"
                    : "bg-[#14151a] border-[#262834] text-slate-300 hover:border-slate-700 hover:bg-[#1a1c24]"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <Sunset className="w-4 h-4" />
                  </div>
                  {attendanceType === "half_day" && (
                    <CheckCircle2 className="w-4 h-4 text-amber-400" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-sm text-white">Half Day</div>
                  <div className="text-[11px] text-slate-400">0.5 Shift (½ Day)</div>
                </div>
              </button>

              {/* Option 3: Over Time */}
              <button
                type="button"
                onClick={() => setAttendanceType("overtime")}
                className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between min-h-[76px] relative ${
                  attendanceType === "overtime"
                    ? "bg-purple-500/15 border-purple-500 text-purple-300 shadow-md ring-2 ring-purple-500/40"
                    : "bg-[#14151a] border-[#262834] text-slate-300 hover:border-slate-700 hover:bg-[#1a1c24]"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center">
                    <Zap className="w-4 h-4" />
                  </div>
                  {attendanceType === "overtime" && (
                    <CheckCircle2 className="w-4 h-4 text-purple-400" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-sm text-white">Over Time</div>
                  <div className="text-[11px] text-slate-400">Half / Full Day OT</div>
                </div>
              </button>

              {/* Option 4: Absent */}
              <button
                type="button"
                onClick={() => {
                  setAttendanceType("absent");
                  setAmount("0");
                }}
                className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between min-h-[76px] relative ${
                  attendanceType === "absent"
                    ? "bg-rose-500/15 border-rose-500 text-rose-300 shadow-md ring-2 ring-rose-500/40"
                    : "bg-[#14151a] border-[#262834] text-slate-300 hover:border-slate-700 hover:bg-[#1a1c24]"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
                    <XCircle className="w-4 h-4" />
                  </div>
                  {attendanceType === "absent" && (
                    <CheckCircle2 className="w-4 h-4 text-rose-400" />
                  )}
                </div>
                <div>
                  <div className="font-bold text-sm text-white">Absent</div>
                  <div className="text-[11px] text-slate-400">Leave / Off Day</div>
                </div>
              </button>
            </div>
          </div>

          {/* 3. Dynamic Overtime Sub-Section (When Over Time is Selected) */}
          {attendanceType === "overtime" && (
            <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/30 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  <span>Overtime Duration</span>
                </span>
                <span className="text-xs font-bold font-mono text-purple-200">
                  {otTach === "0.5" ? "Half Day (0.5)" : "Full Day (1.0)"}
                </span>
              </div>

              {/* Half Day / Full Day Selector ONLY */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setOtTach("0.5")}
                  className={`p-3 rounded-xl text-left transition-all border flex items-center justify-between ${
                    otTach === "0.5"
                      ? "bg-purple-600/25 text-white border-purple-400 shadow-sm ring-2 ring-purple-500/40"
                      : "bg-[#1c1d26] text-slate-300 border-[#2f3142] hover:border-purple-500/40 hover:text-white"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">Half Day</div>
                    <div className="text-[10px] text-purple-200/80 font-mono">0.5 Extra Day</div>
                  </div>
                  {otTach === "0.5" && <CheckCircle2 className="w-4 h-4 text-purple-300 shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => setOtTach("1")}
                  className={`p-3 rounded-xl text-left transition-all border flex items-center justify-between ${
                    otTach === "1"
                      ? "bg-purple-600/25 text-white border-purple-400 shadow-sm ring-2 ring-purple-500/40"
                      : "bg-[#1c1d26] text-slate-300 border-[#2f3142] hover:border-purple-500/40 hover:text-white"
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">Full Day</div>
                    <div className="text-[10px] text-purple-200/80 font-mono">1.0 Extra Day</div>
                  </div>
                  {otTach === "1" && <CheckCircle2 className="w-4 h-4 text-purple-300 shrink-0" />}
                </button>
              </div>

              {/* Full Day + OT Switch */}
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1 border-t border-purple-500/20">
                <input
                  type="checkbox"
                  checked={includeFullShift}
                  onChange={(e) => setIncludeFullShift(e.target.checked)}
                  className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                />
                <span className={includeFullShift ? "text-slate-200 font-medium" : "text-amber-300 font-semibold"}>
                  {includeFullShift
                    ? "Includes regular Full Day Shift (1 Day) + Overtime"
                    : "Overtime Only (0 regular shift — for extra OT at another site)"}
                </span>
              </label>
            </div>
          )}

          {/* 4. Project Selection (Hidden if Absent) */}
          {attendanceType !== "absent" && (
            <div className="space-y-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-400" />
                    <span>Site / Project Worked</span>
                  </label>
                  {projectId.startsWith("non_client_") && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Non-Client Work
                    </span>
                  )}
                </div>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#121317] border border-[#2d303a] rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                >
                  <optgroup label="📋 Registered Client Projects">
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.place ? `(${p.place})` : ""}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="⚡ Non-Client / General Duties">
                    <option value="non_client_none">⚡ General Work (No Specific Site)</option>
                    <option value="non_client_workshop">🛠️ Workshop / Shop Duty</option>
                    <option value="non_client_maintenance">🔧 General Maintenance / Service</option>
                    <option value="non_client_custom">📍 Other External Site (Unlisted)...</option>
                  </optgroup>
                </select>
              </div>

              {/* Dynamic text input when Other External Site is chosen */}
              {projectId === "non_client_custom" && (
                <div className="space-y-1.5 p-3 rounded-2xl bg-amber-500/5 border border-amber-500/30 animate-in fade-in slide-in-from-top-1 duration-150">
                  <label className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                    <span>Specify Site / Project Name</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Adimali Panchayat, KSEB Substation, Rajan House..."
                    value={customSiteName}
                    onChange={(e) => setCustomSiteName(e.target.value)}
                    autoFocus
                    className="w-full px-3.5 py-2.5 bg-[#121317] border border-[#2d303a] rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                  <p className="text-[10px] text-slate-400">
                    This work won&apos;t be billed to any registered client project.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 5. Optional Wage Paid (Disabled for Absent) */}
          {attendanceType !== "absent" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Wage Paid for this Day (Optional)</span>
                </label>
                <span className="text-[10px] text-slate-500">Leave blank if paying later</span>
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-bold">
                  ₹
                </span>
                <input
                  type="number"
                  placeholder="e.g. 900 (or leave 0)"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full pl-8 pr-4 py-2.5 bg-[#121317] border border-[#2d303a] rounded-xl text-sm font-mono text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="pt-2">
            <Button
              type="submit"
              disabled={isSaving}
              className={`w-full py-3 h-11 rounded-2xl font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 ${
                attendanceType === "absent"
                  ? "bg-rose-600 hover:bg-rose-500 text-white"
                  : attendanceType === "overtime"
                  ? "bg-purple-600 hover:bg-purple-500 text-white"
                  : attendanceType === "half_day"
                  ? "bg-amber-600 hover:bg-amber-500 text-white"
                  : "bg-emerald-600 hover:bg-emerald-500 text-white"
              }`}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Attendance...</span>
                </>
              ) : attendanceType === "absent" ? (
                <>
                  <XCircle className="w-4 h-4" />
                  <span>Mark as Absent</span>
                </>
              ) : attendanceType === "overtime" ? (
                <>
                  <Zap className="w-4 h-4" />
                  <span>Record Overtime ({otTach === "0.5" ? "Half Day" : "Full Day"})</span>
                </>
              ) : attendanceType === "half_day" ? (
                <>
                  <Sunset className="w-4 h-4" />
                  <span>Record Half Day Attendance</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Record Full Day Attendance</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
