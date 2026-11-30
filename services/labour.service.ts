import { createClient } from "@/lib/supabase/server";
import { Labour, CreateLabourDTO, LabourEntry, CreateLabourEntryDTO, LabourAttendanceStatus } from "@/lib/types/labour";
import { withTimeout } from "@/lib/timeout";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUUID(id?: string | null): boolean {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

const WORKER_COLUMNS = "id, name, phone, place, created_at, updated_at";
const LABOUR_LOG_COLUMNS =
  "id, worker_id, project_id, work_date, day, tach, ot, amount_paid, balance_amount, attendance_status, created_at, projects(id, name, place)";
const LABOUR_LOG_COLUMNS_NO_BALANCE =
  "id, worker_id, project_id, work_date, day, tach, ot, amount_paid, attendance_status, created_at, projects(id, name, place)";
const LABOUR_LOG_COLUMNS_LEGACY =
  "id, worker_id, project_id, work_date, day, tach, ot, amount_paid, created_at, projects(id, name, place)";

export async function getLaboursService(): Promise<{ data: Labour[]; error?: string }> {
  return withTimeout(
    (async () => {
      try {
        const supabase = await createClient();

        let { data, error } = await supabase
          .from("workers")
          .select(WORKER_COLUMNS)
          .order("created_at", { ascending: false });

        if (error && (error.code === "PGRST303" || error.message?.includes("JWT issued at future"))) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const retry = await supabase
            .from("workers")
            .select(WORKER_COLUMNS)
            .order("created_at", { ascending: false });
          if (!retry.error) {
            data = retry.data;
            error = null;
          }
        }

        if (error) {
          console.error("Error fetching workers:", error.message || error);
          return { data: [], error: error.message };
        }

        const formattedData: Labour[] = ((data as unknown as Labour[]) || []).map((row) => ({
          id: row.id,
          name: row.name,
          phone: row.phone,
          place: row.place,
          created_at: row.created_at,
          updated_at: row.updated_at,
        }));

        return { data: formattedData };
      } catch (error) {
        console.error("Service error (getLabours):", error);
        return { data: [], error: error instanceof Error ? error.message : "Internal server error" };
      }
    })(),
    { data: [], error: "timeout" },
    5000
  );
}

export async function getLabourByIdService(id: string): Promise<{ data?: Labour; error?: string }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("workers")
      .select(WORKER_COLUMNS)
      .eq("id", id)
      .single();

    if (error) {
      return { error: error.message };
    }
    return { data: data as Labour };
  } catch (err: unknown) {
    return { error: err instanceof Error ? err.message : "Error fetching worker" };
  }
}

export async function createLabourService(input: CreateLabourDTO): Promise<{ data?: Labour; error?: string }> {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("workers")
      .insert({
        name: input.name,
        phone: input.phone,
        place: input.place,
      })
      .select(WORKER_COLUMNS)
      .single();

    if (error) {
      console.error("Error creating worker:", error.message || error);
      return { error: "Failed to create worker" };
    }

    if (data) {
      return {
        data: {
          id: data.id,
          name: data.name,
          phone: data.phone,
          place: data.place,
          created_at: data.created_at,
          updated_at: data.updated_at,
        },
      };
    }

    return { error: "Failed to return created worker" };
  } catch (error) {
    console.error("Service error (createLabour):", error);
    return { error: "Internal server error" };
  }
}

export async function deleteLabourService(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(id)) {
    return { success: false, error: "Invalid worker ID format." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("workers")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting worker:", error.message || error);
      return { success: false, error: "Failed to delete worker" };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (deleteLabour):", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function getLabourEntriesService(
  workerId?: string,
  projectId?: string
): Promise<{ data: LabourEntry[]; error?: string }> {
  try {
    if (workerId && !isValidUUID(workerId)) {
      return { data: [] };
    }
    if (projectId && !isValidUUID(projectId)) {
      return { data: [] };
    }

    const supabase = await createClient();

    let query = supabase
      .from("labour_logs")
      .select(LABOUR_LOG_COLUMNS)
      .order("work_date", { ascending: false });

    if (workerId) {
      query = query.eq("worker_id", workerId);
    }
    if (projectId) {
      query = query.eq("project_id", projectId);
    }

    const initialRes = await query;
    let data: unknown = initialRes.data;
    let error: { message?: string; code?: string } | null = initialRes.error;

    // Fallback: Clock skew retry (JWT issued at future / PGRST303)
    if (error && (error.code === "PGRST303" || error.message?.includes("JWT issued at future"))) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const retryRes = await query;
      if (!retryRes.error) {
        data = retryRes.data;
        error = null;
      } else {
        error = retryRes.error;
      }
    }

    // Fallback 1: If balance_amount column does not exist yet, query with LABOUR_LOG_COLUMNS_NO_BALANCE
    if (error && (error.message?.includes("balance_amount") || error.code === "42703")) {
      let retryQuery = supabase
        .from("labour_logs")
        .select(LABOUR_LOG_COLUMNS_NO_BALANCE)
        .order("work_date", { ascending: false });

      if (workerId) {
        retryQuery = retryQuery.eq("worker_id", workerId);
      }
      if (projectId) {
        retryQuery = retryQuery.eq("project_id", projectId);
      }

      const retryRes = await retryQuery;
      if (!retryRes.error) {
        data = retryRes.data;
        error = null;
      } else {
        error = retryRes.error;
      }
    }

    // Fallback 2: If attendance_status column does not exist yet, query with legacy columns
    if (error && (error.message?.includes("attendance_status") || error.code === "42703")) {
      let retryQuery = supabase
        .from("labour_logs")
        .select(LABOUR_LOG_COLUMNS_LEGACY)
        .order("work_date", { ascending: false });

      if (workerId) {
        retryQuery = retryQuery.eq("worker_id", workerId);
      }
      if (projectId) {
        retryQuery = retryQuery.eq("project_id", projectId);
      }

      const retryRes = await retryQuery;
      if (!retryRes.error) {
        data = retryRes.data;
        error = null;
      }
    }

    // Fallback 2: If table hasn't been renamed to labour_logs yet
    if (error && (error.code === "PGRST205" || error.message?.includes("labour_logs"))) {
      let fallbackQuery = supabase
        .from("labour_entries")
        .select("*, projects(id, name, place)")
        .order("work_date", { ascending: false });

      if (workerId) {
        fallbackQuery = fallbackQuery.eq("worker_id", workerId);
      }
      if (projectId) {
        fallbackQuery = fallbackQuery.eq("project_id", projectId);
      }

      const fb = await fallbackQuery;
      if (!fb.error) {
        data = fb.data;
        error = null;
      }
    }

    if (error) {
      console.error("Error fetching labour logs:", error.message || error);
      return { data: [], error: error.message || "Failed to fetch labour logs" };
    }

    // Fetch worker names to attach to records
    const workerMap = new Map<string, string>();
    try {
      const { data: workersData } = await supabase.from("workers").select("id, name");
      if (workersData) {
        for (const w of workersData) {
          if (w.id && w.name) {
            workerMap.set(w.id, w.name);
          }
        }
      }
    } catch (wErr) {
      console.error("Failed to fetch worker names:", wErr);
    }

    interface LabourEntryDbRow {
      id: string;
      worker_id: string;
      work_date?: string;
      day?: string;
      project_id?: string | null;
      projects?: {
        name?: string;
        place?: string;
      } | null;
      tach?: string | number;
      ot?: string | number;
      amount_paid?: number | string;
      amount?: number | string;
      total_amount?: number | string;
      balance_amount?: number | string;
      attendance_status?: string;
      created_at?: string;
    }

    const formattedData: LabourEntry[] = ((data as unknown as LabourEntryDbRow[]) || []).map((row) => {
      const proj = row.projects;
      const projectName = proj?.name ? `${proj.name}${proj.place ? ` (${proj.place})` : ""}` : "Site";
      const workDate = row.work_date ? new Date(row.work_date) : new Date();
      let day = row.day || workDate.toLocaleDateString("en-US", { weekday: "short" });
      let paymentMethod = "Cash";
      let notes: string | undefined = undefined;
      let customSite: string | undefined = undefined;

      if (day && day.includes("||")) {
        const parts = day.split("||");
        day = parts[0] || workDate.toLocaleDateString("en-US", { weekday: "short" });

        const sitePart = parts.find((p) => p.startsWith("SITE:"));
        if (sitePart) {
          customSite = sitePart.replace("SITE:", "").trim();
        }

        const methodPart = parts.find((p) => p.startsWith("METHOD:"));
        if (methodPart) {
          paymentMethod = methodPart.replace("METHOD:", "").trim();
        } else if (parts[1] && !parts[1].includes(":")) {
          paymentMethod = parts[1];
        }

        const notePart = parts.find((p) => p.startsWith("NOTE:"));
        if (notePart) {
          notes = notePart.replace("NOTE:", "").trim() || undefined;
        } else if (parts[2] && !parts[2].includes(":")) {
          notes = parts.slice(2).join("||").trim() || undefined;
        }
      }

      const paid = Number(row.amount_paid ?? row.amount ?? row.total_amount) || 0;
      const rawStatus = (row.attendance_status || "").trim().toLowerCase();

      const tNum = Number(row.tach);
      const oNum = Number(row.ot) || 0;

      let status: LabourAttendanceStatus = "full_day";
      if (rawStatus === "payment_only" || (tNum === 0 && oNum === 0 && paid > 0)) {
        status = "payment_only";
      } else if (rawStatus === "absent" || (tNum === 0 && oNum === 0 && paid === 0)) {
        status = "absent";
      } else if (rawStatus === "overtime" || oNum > 0) {
        status = "overtime";
      } else if (rawStatus === "half_day" || tNum === 0.5) {
        status = "half_day";
      } else if (rawStatus === "full_day") {
        status = "full_day";
      } else {
        if (oNum > 0) status = "overtime";
        else if (tNum === 0.5) status = "half_day";
        else if (tNum === 0) status = paid > 0 ? "payment_only" : "absent";
        else status = "full_day";
      }

      // Payments do not belong to a client site unless custom site explicitly set
      const isPayment = status === "payment_only";
      const finalProjectName = isPayment
        ? (customSite && customSite !== "Direct Wage" ? customSite : "Direct Wage")
        : customSite || (projectName !== "Site" ? projectName : "General Work");
      const finalNotes = (row as unknown as { notes?: string }).notes || notes;
      const finalPaymentMethod = (row as unknown as { payment_method?: string }).payment_method || paymentMethod;

      const tachVal =
        row.tach !== undefined && row.tach !== null
          ? String(row.tach)
          : status === "absent" || status === "payment_only"
          ? "0"
          : "1";

      const workerName = workerMap.get(row.worker_id) || "Worker";

      const balance = Number(row.balance_amount) || 0;

      return {
        id: row.id,
        worker_id: row.worker_id,
        worker_name: workerName,
        date: row.work_date || "",
        day,
        project_id: row.project_id || "",
        project_name: finalProjectName,
        tach: tachVal,
        ot: String(row.ot ?? "0"),
        amount_paid: paid,
        amount: paid,
        balance_amount: balance,
        notes: finalNotes,
        payment_method: finalPaymentMethod,
        attendance_status: status,
        created_at: row.created_at,
      };
    });

    return { data: formattedData };
  } catch (error) {
    console.error("Service error (getLabourEntries):", error);
    return { data: [], error: "Internal server error" };
  }
}

export async function getLabourEntriesByProjectService(
  projectId: string
): Promise<{ data: LabourEntry[]; error?: string }> {
  return getLabourEntriesService(undefined, projectId);
}

export async function createLabourEntryService(input: CreateLabourEntryDTO): Promise<{ data?: LabourEntry; error?: string }> {
  try {
    const supabase = await createClient();

    const workDate = new Date(input.date);
    const baseDay = input.day || workDate.toLocaleDateString("en-US", { weekday: "short" });
    const paidAmount = Number(input.amount_paid ?? input.amount) || 0;
    const balanceAmount = Number(input.balance_amount) || 0;

    const rawTach = input.tach !== undefined && input.tach !== null ? String(input.tach).trim() : "";
    const parsedTach = rawTach !== "" && !isNaN(Number(rawTach)) ? Number(rawTach) : null;
    const parsedOt = Number(input.ot) || 0;

    // Determine attendance status
    let attendanceStatus: LabourAttendanceStatus = input.attendance_status as LabourAttendanceStatus;
    if (!attendanceStatus) {
      if (parsedOt > 0) attendanceStatus = "overtime";
      else if (parsedTach === 0.5) attendanceStatus = "half_day";
      else if (parsedTach === 0) attendanceStatus = paidAmount > 0 ? "payment_only" : "absent";
      else attendanceStatus = "full_day";
    }

    // Determine tach: absent and payment_only are strictly 0 tach
    const tachNum: number =
      attendanceStatus === "absent" || attendanceStatus === "payment_only"
        ? 0
        : parsedTach !== null
        ? parsedTach
        : 1;

    const otNum: number = attendanceStatus === "absent" ? 0 : parsedOt;

    // Encode paymentMethod, notes, and custom site name into day as reliable fallback
    let dayToSave = baseDay;
    const metadataParts: string[] = [];
    if (input.payment_method) metadataParts.push(`METHOD:${input.payment_method}`);
    if (input.notes) metadataParts.push(`NOTE:${input.notes}`);
    if (input.project_name && input.project_name.trim() !== "") {
      metadataParts.push(`SITE:${input.project_name.trim()}`);
    }

    if (metadataParts.length > 0) {
      dayToSave = `${baseDay}||${metadataParts.join("||")}`;
    }

    // Sanitize project_id to ensure invalid string (e.g. non_client_custom) is never passed to Postgres UUID column
    const hasValidProjectId = isValidUUID(input.project_id);
    let resolvedProjectId: string | null = hasValidProjectId ? input.project_id! : null;

    if (!resolvedProjectId) {
      const { data: anyProj } = await supabase.from("projects").select("id").limit(1).maybeSingle();
      if (anyProj?.id) {
        resolvedProjectId = anyProj.id;
      }
    }

    const insertPayload: Record<string, unknown> = {
      worker_id: input.worker_id,
      project_id: resolvedProjectId,
      work_date: input.date,
      day: dayToSave,
      tach: tachNum,
      ot: otNum,
      amount_paid: paidAmount,
      balance_amount: balanceAmount,
      attendance_status: attendanceStatus,
    };

    const initialInsert = await supabase
      .from("labour_logs")
      .insert(insertPayload)
      .select(LABOUR_LOG_COLUMNS)
      .single();

    let data: unknown = initialInsert.data;
    let error: { message?: string; code?: string } | null = initialInsert.error;

    // Fallback -1: If project_id violates not-null constraint in database
    if (error && (error.message?.includes("project_id") && (error.message?.includes("not-null") || error.code === "23502"))) {
      const { data: anyProj } = await supabase.from("projects").select("id").limit(1).maybeSingle();
      if (anyProj?.id) {
        insertPayload.project_id = anyProj.id;
        const retryProj = await supabase
          .from("labour_logs")
          .insert(insertPayload)
          .select(LABOUR_LOG_COLUMNS)
          .single();
        if (!retryProj.error && retryProj.data) {
          data = retryProj.data;
          error = null;
        } else {
          error = retryProj.error;
        }
      }
    }

    // Fallback 0: If balance_amount column does not exist yet in labour_logs
    if (error && (error.message?.includes("balance_amount") || error.code === "42703")) {
      delete insertPayload.balance_amount;
      const retryBalance = await supabase
        .from("labour_logs")
        .insert(insertPayload)
        .select(LABOUR_LOG_COLUMNS_NO_BALANCE)
        .single();

      if (!retryBalance.error && retryBalance.data) {
        data = retryBalance.data;
        error = null;
      } else {
        error = retryBalance.error;
      }
    }

    // Fallback 1: If attendance_status column does not exist yet in labour_logs
    if (error && (error.message?.includes("attendance_status") || error.code === "42703")) {
      delete insertPayload.attendance_status;
      const retry = await supabase
        .from("labour_logs")
        .insert(insertPayload)
        .select(LABOUR_LOG_COLUMNS_LEGACY)
        .single();

      if (!retry.error && retry.data) {
        data = retry.data;
        error = null;
      } else {
        error = retry.error;
      }
    }

    // Fallback 2: If amount_paid column doesn't exist yet, retry with amount
    if (error && (error.message?.includes("amount_paid") || error.code === "42703")) {
      const fbAmountPayload: Record<string, unknown> = {
        ...insertPayload,
        amount: paidAmount,
      };
      delete fbAmountPayload.amount_paid;

      const fbAmount = await supabase
        .from("labour_logs")
        .insert(fbAmountPayload)
        .select("*, projects(id, name, place)")
        .single();

      if (!fbAmount.error && fbAmount.data) {
        data = fbAmount.data;
        error = null;
      }
    }

    // Fallback 3: If labour_logs table hasn't been renamed yet
    if (error && (error.code === "PGRST205" || error.message?.includes("labour_logs"))) {
      const fb = await supabase
        .from("labour_entries")
        .insert({
          worker_id: input.worker_id,
          project_id: input.project_id || null,
          work_date: input.date,
          total_amount: paidAmount,
        })
        .select("*, projects(id, name, place)")
        .single();

      if (!fb.error && fb.data) {
        data = fb.data;
        error = null;
      }
    }

    if (error) {
      console.error("Error creating labour log:", error.message || error);
      return { error: "Failed to create labour log" };
    }

    if (data) {
      interface LabourLogSingleResult {
        id: string;
        worker_id: string;
        work_date?: string;
        day?: string;
        project_id?: string | null;
        projects?: {
          name?: string;
          place?: string;
        } | { name?: string; place?: string }[] | null;
        tach?: string | number;
        ot?: string | number;
        amount_paid?: number | string;
        amount?: number | string;
        total_amount?: number | string;
        balance_amount?: number | string;
        attendance_status?: string;
        created_at?: string;
      }

      const row = data as unknown as LabourLogSingleResult;
      const proj = Array.isArray(row.projects) ? row.projects[0] : row.projects;
      const projectName = proj?.name ? `${proj.name}${proj.place ? ` (${proj.place})` : ""}` : "Site";
      const returnPaid = Number(row.amount_paid ?? row.amount ?? row.total_amount ?? paidAmount) || 0;

      const finalTach =
        row.tach !== undefined && row.tach !== null
          ? String(row.tach)
          : String(tachNum);

      return {
        data: {
          id: row.id,
          worker_id: row.worker_id,
          date: row.work_date || input.date,
          day: baseDay,
          project_id: row.project_id || "",
          project_name: input.project_name || projectName,
          tach: finalTach,
          ot: String(row.ot !== undefined && row.ot !== null ? row.ot : otNum),
          amount_paid: returnPaid,
          amount: returnPaid,
          balance_amount: Number(row.balance_amount) || balanceAmount,
          notes: input.notes,
          payment_method: input.payment_method || "Cash",
          attendance_status: (row.attendance_status as LabourAttendanceStatus) || attendanceStatus,
          created_at: row.created_at || new Date().toISOString(),
        },
      };
    }

    return { error: "Failed to return created log" };
  } catch (error) {
    console.error("Service error (createLabourEntry):", error);
    return { error: "Internal server error" };
  }
}

export async function deleteLabourEntryService(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(id)) {
    return { success: false, error: "Invalid labour log ID format." };
  }

  try {
    const supabase = await createClient();

    // Delete associated expense if it exists
    try {
      await supabase.from("expenses").delete().eq("labour_log_id", id);
    } catch {
      // Ignore if labour_log_id column doesn't exist
    }

    let { error } = await supabase
      .from("labour_logs")
      .delete()
      .eq("id", id);

    if (error && (error.code === "PGRST205" || error.message?.includes("labour_logs"))) {
      const fb = await supabase
        .from("labour_entries")
        .delete()
        .eq("id", id);
      error = fb.error;
    }

    if (error) {
      console.error("Error deleting labour log:", error.message || error);
      return { success: false, error: "Failed to delete labour log" };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (deleteLabourEntry):", error);
    return { success: false, error: "Internal server error" };
  }
}
