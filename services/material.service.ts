import { createClient } from "@/lib/supabase/server";
import {
  Material,
  MaterialList,
  MaterialListItem,
  CreateMaterialDTO,
  CreateMaterialListDTO,
} from "@/lib/types/material";
import { withTimeout } from "@/lib/timeout";

export type { CreateMaterialDTO };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUUID(id?: string | null): boolean {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

const MATERIAL_COLUMNS = "id, name, cat, brand, unit, created_at, updated_at";
const MATERIAL_LIST_COLUMNS =
  "id, project_id, title, status, notes, created_at, updated_at, projects(project_number, name, place)";
const MATERIAL_LIST_ITEM_COLUMNS =
  "id, list_id, material_id, name, brand, unit, qty, is_purchased, created_at";

interface MaterialListDbRow {
  id: string;
  project_id?: string | null;
  projects?: {
    project_number?: string;
    name?: string;
    place?: string | null;
  } | null;
  title: string;
  status?: string;
  notes?: string | null;
  material_list_items?: { id: string }[];
  created_at?: string;
  updated_at?: string;
}

interface MaterialListItemDbRow {
  id: string;
  list_id: string;
  material_id?: string | null;
  name: string;
  brand?: string | null;
  unit: string;
  qty: number | string;
  is_purchased?: boolean;
  created_at?: string;
}

export async function getMaterialsService(): Promise<{ data: Material[]; error?: string }> {
  return withTimeout(
    (async () => {
      try {
        const supabase = await createClient();

        let { data, error } = await supabase
          .from("materials")
          .select(MATERIAL_COLUMNS)
          .order("created_at", { ascending: false });

        if (error && (error.code === "PGRST303" || error.message?.includes("JWT issued at future"))) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const retry = await supabase
            .from("materials")
            .select(MATERIAL_COLUMNS)
            .order("created_at", { ascending: false });
          if (!retry.error) {
            data = retry.data;
            error = null;
          }
        }

        if (error) {
          console.error("Error fetching materials:", error.message || error);
          return { data: [], error: error.message };
        }

        const formattedData: Material[] = ((data as unknown as Material[]) || []).map((row) => ({
          id: row.id,
          name: row.name,
          cat: row.cat || null,
          brand: row.brand || null,
          unit: row.unit,
          created_at: row.created_at,
          updated_at: row.updated_at,
        }));

        return { data: formattedData };
      } catch (error) {
        console.error("Service error (getMaterials):", error);
        return { data: [], error: error instanceof Error ? error.message : "Internal server error" };
      }
    })(),
    { data: [], error: "timeout" },
    5000
  );
}

export async function getMaterialByIdService(id: string): Promise<{ data?: Material; error?: string }> {
  if (!isValidUUID(id)) {
    return { error: "Invalid material ID format." };
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("materials")
      .select(MATERIAL_COLUMNS)
      .eq("id", id)
      .single();

    if (error) {
      console.error("Error fetching material:", error);
      return { error: "Failed to fetch material" };
    }

    return { data: data as Material };
  } catch (error) {
    console.error("Service error (getMaterialById):", error);
    return { error: "Internal server error" };
  }
}

export async function createMaterialService(
  input: CreateMaterialDTO
): Promise<{ data?: Material; error?: string }> {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("materials")
      .insert({
        name: input.name,
        cat: input.cat || null,
        brand: input.brand || null,
        unit: input.unit || "nos",
      })
      .select(MATERIAL_COLUMNS)
      .single();

    if (error) {
      console.error("Error creating material:", error);
      return { error: "Failed to create material" };
    }

    return { data: data as Material };
  } catch (error) {
    console.error("Service error (createMaterial):", error);
    return { error: "Internal server error" };
  }
}

/**
 * Helper: Find or create a material in the main materials catalog (public.materials)
 * Automatically ensures custom items added to lists are saved into the master materials list.
 */
export async function findOrCreateMaterialService(item: {
  name: string;
  cat?: string | null;
  brand?: string | null;
  unit?: string | null;
}): Promise<{ data?: Material; error?: string }> {
  try {
    const supabase = await createClient();
    const cleanName = item.name.trim();
    if (!cleanName) {
      return { error: "Material name is required." };
    }

    // 1. Check if a material with the same name already exists in materials (case-insensitive)
    const { data: existing, error: findError } = await supabase
      .from("materials")
      .select(MATERIAL_COLUMNS)
      .ilike("name", cleanName)
      .limit(1)
      .maybeSingle();

    if (!findError && existing?.id) {
      return { data: existing as Material };
    }

    // 2. Insert into public.materials table
    const insertData: Record<string, unknown> = {
      name: cleanName,
      cat: item.cat?.trim() || "Electrical",
      brand: item.brand?.trim() || null,
      unit: item.unit?.trim() || "No",
    };

    const { data: inserted, error: insertError } = await supabase
      .from("materials")
      .insert(insertData)
      .select(MATERIAL_COLUMNS)
      .single();

    if (insertError) {
      console.error("Error inserting custom material into materials catalog:", insertError.message);
      return { error: insertError.message };
    }

    return { data: inserted as Material };
  } catch (err) {
    console.error("Service error (findOrCreateMaterialService):", err);
    return { error: err instanceof Error ? err.message : "Internal server error" };
  }
}

export async function updateMaterialService(
  id: string,
  input: Partial<{ name: string; cat: string; brand: string; unit: string }>
): Promise<{ data?: Material; error?: string }> {
  if (!isValidUUID(id)) {
    return { error: "Invalid material ID format." };
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("materials")
      .update(input)
      .eq("id", id)
      .select(MATERIAL_COLUMNS)
      .single();

    if (error) {
      console.error("Error updating material:", error);
      return { error: "Failed to update material" };
    }

    return { data: data as Material };
  } catch (error) {
    console.error("Service error (updateMaterial):", error);
    return { error: "Internal server error" };
  }
}

export async function deleteMaterialService(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(id)) {
    return { success: false, error: "Invalid material ID format." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("materials")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting material:", error);
      return { success: false, error: "Failed to delete material" };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (deleteMaterial):", error);
    return { success: false, error: "Internal server error" };
  }
}

/**
 * Service: Fetch all material lists (both project and non-project lists)
 */
export async function getMaterialListsService(): Promise<{ data: MaterialList[]; error?: string }> {
  return withTimeout(
    (async () => {
      try {
        const supabase = await createClient();

        const { data, error } = await supabase
          .from("material_lists")
          .select("id, project_id, title, status, notes, created_at, updated_at, projects(project_number, name, place), material_list_items(id)")
          .order("created_at", { ascending: false });

        if (error) {
          console.error("Error fetching material lists:", error);
          return { data: [], error: error.message || "Failed to fetch material lists" };
        }

        const formattedData: MaterialList[] = ((data as unknown as MaterialListDbRow[]) || []).map((row) => ({
          id: row.id,
          project_id: row.project_id || null,
          project_number: row.projects?.project_number,
          project_name: row.projects?.name,
          project_place: row.projects?.place || null,
          client_name: row.projects?.name,
          title: row.title,
          status: row.status || "Draft",
          notes: row.notes || null,
          item_count: Array.isArray(row.material_list_items) ? row.material_list_items.length : 0,
          created_at: row.created_at || new Date().toISOString(),
          updated_at: row.updated_at,
        }));

        return { data: formattedData };
      } catch (error) {
        console.error("Service error (getMaterialLists):", error);
        return { data: [], error: "Internal server error" };
      }
    })(),
    { data: [], error: "timeout" },
    5000
  );
}

/**
 * Service: Fetch material lists created under a specific project
 */
export async function getMaterialListsByProjectIdService(
  projectId: string
): Promise<{ data: MaterialList[]; error?: string }> {
  if (!isValidUUID(projectId)) {
    return { data: [] };
  }
  return withTimeout(
    (async () => {
      try {
        const supabase = await createClient();

        const { data, error } = await supabase
          .from("material_lists")
          .select("id, project_id, title, status, notes, created_at, updated_at, projects(project_number, name, place), material_list_items(id)")
          .eq("project_id", projectId)
          .order("created_at", { ascending: false });

        if (error) {
          console.error("Error fetching project material lists:", error);
          return { data: [], error: error.message || "Failed to fetch material lists" };
        }

        const formattedData: MaterialList[] = ((data as unknown as MaterialListDbRow[]) || []).map((row) => ({
          id: row.id,
          project_id: row.project_id || null,
          project_number: row.projects?.project_number,
          project_name: row.projects?.name,
          project_place: row.projects?.place || null,
          title: row.title || "Untitled List",
          status: row.status || "Draft",
          notes: row.notes,
          item_count: Array.isArray(row.material_list_items) ? row.material_list_items.length : 0,
          created_at: row.created_at || new Date().toISOString(),
          updated_at: row.updated_at,
        }));

        return { data: formattedData };
      } catch (error) {
        console.error("Service error (getMaterialListsByProjectIdService):", error);
        return { data: [], error: "Internal server error" };
      }
    })(),
    { data: [], error: "timeout" },
    5000
  );
}

/**
 * Service: Fetch a single material list with all its line items
 */
export async function getMaterialListByIdService(
  id: string
): Promise<{ data?: { list: MaterialList; items: MaterialListItem[] }; error?: string }> {
  if (!isValidUUID(id)) {
    return { error: "Invalid material list ID format." };
  }

  try {
    const supabase = await createClient();

    const [listRes, itemsRes] = await Promise.all([
      supabase
        .from("material_lists")
        .select(MATERIAL_LIST_COLUMNS)
        .eq("id", id)
        .single(),
      supabase
        .from("material_list_items")
        .select(MATERIAL_LIST_ITEM_COLUMNS)
        .eq("list_id", id)
        .order("created_at", { ascending: true }),
    ]);

    if (listRes.error) {
      console.error("Error fetching material list:", listRes.error);
      return { error: "Failed to fetch material list" };
    }

    if (itemsRes.error) {
      console.error("Error fetching material list items:", itemsRes.error);
      return { error: "Failed to fetch material list items" };
    }

    const listRow = listRes.data as unknown as MaterialListDbRow;
    const formattedList: MaterialList = {
      id: listRow.id,
      project_id: listRow.project_id || null,
      project_number: listRow.projects?.project_number,
      project_name: listRow.projects?.name,
      project_place: listRow.projects?.place || null,
      client_name: listRow.projects?.name,
      title: listRow.title,
      status: listRow.status || "Draft",
      notes: listRow.notes || null,
      created_at: listRow.created_at || new Date().toISOString(),
      updated_at: listRow.updated_at,
    };

    const formattedItems: MaterialListItem[] = ((itemsRes.data as unknown as MaterialListItemDbRow[]) || []).map((row) => ({
      id: row.id,
      list_id: row.list_id,
      material_id: row.material_id || null,
      name: row.name,
      brand: row.brand || null,
      unit: row.unit || "No",
      qty: Number(row.qty) || 1,
      is_purchased: Boolean(row.is_purchased),
      created_at: row.created_at || new Date().toISOString(),
    }));

    return { data: { list: formattedList, items: formattedItems } };
  } catch (error) {
    console.error("Service error (getMaterialListById):", error);
    return { error: "Internal server error" };
  }
}

/**
 * Service: Create a material list with all its items in one operation
 */
export async function createMaterialListService(
  input: CreateMaterialListDTO
): Promise<{ data?: MaterialList; error?: string }> {
  try {
    const supabase = await createClient();

    // 1. Insert header
    const { data: listData, error: listError } = await supabase
      .from("material_lists")
      .insert({
        project_id: isValidUUID(input.project_id) ? input.project_id : null,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        status: "Draft",
      })
      .select(MATERIAL_LIST_COLUMNS)
      .single();

    if (listError || !listData) {
      console.error("Error creating material list header:", listError);
      return { error: listError?.message || "Failed to create material list" };
    }

    const createdList = listData as unknown as MaterialListDbRow;

    // 2. Insert items if any
    if (input.items && input.items.length > 0) {
      // Ensure any custom items (without a valid material_id) are also saved to the main materials catalog
      const itemsPayload = await Promise.all(
        input.items.map(async (item) => {
          let matId = isValidUUID(item.material_id) ? item.material_id : null;
          let brand = item.brand?.trim() || null;
          let unit = item.unit?.trim() || "No";
          const cat = item.cat?.trim() || null;

          if (!matId && item.name?.trim()) {
            try {
              const syncRes = await findOrCreateMaterialService({
                name: item.name,
                cat,
                brand,
                unit,
              });
              if (syncRes.data?.id) {
                matId = syncRes.data.id;
                if (!brand && syncRes.data.brand) brand = syncRes.data.brand;
                if (!unit && syncRes.data.unit) unit = syncRes.data.unit;
              }
            } catch (err) {
              console.warn("Failed to sync custom item to materials table:", err);
            }
          }

          return {
            list_id: createdList.id,
            material_id: matId,
            name: item.name.trim(),
            brand,
            unit,
            qty: Number(item.qty) || 1,
            is_purchased: false,
          };
        })
      );

      const { error: itemsError } = await supabase
        .from("material_list_items")
        .insert(itemsPayload);

      if (itemsError) {
        console.error("Error inserting material list items:", itemsError);
      }
    }

    return {
      data: {
        id: createdList.id,
        project_id: createdList.project_id || null,
        project_number: createdList.projects?.project_number,
        project_name: createdList.projects?.name,
        title: createdList.title,
        status: createdList.status || "Draft",
        notes: createdList.notes || null,
        item_count: input.items?.length || 0,
        created_at: createdList.created_at || new Date().toISOString(),
        updated_at: createdList.updated_at,
      },
    };
  } catch (error) {
    console.error("Service error (createMaterialList):", error);
    return { error: "Internal server error" };
  }
}

/**
 * Service: Toggle checkbox state of an item in the list
 */
export async function toggleMaterialListItemPurchasedService(
  itemId: string,
  isPurchased: boolean
): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(itemId)) {
    return { success: false, error: "Invalid item ID format." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("material_list_items")
      .update({ is_purchased: isPurchased })
      .eq("id", itemId);

    if (error) {
      console.error("Error toggling item purchased status:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (toggleMaterialListItemPurchased):", error);
    return { success: false, error: "Internal server error" };
  }
}

/**
 * Service: Update the quantity of an item in the list
 */
export async function updateMaterialListItemQtyService(
  itemId: string,
  qty: number
): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(itemId)) {
    return { success: false, error: "Invalid item ID format." };
  }
  const validQty = Math.max(1, Number(qty) || 1);

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("material_list_items")
      .update({ qty: validQty })
      .eq("id", itemId);

    if (error) {
      console.error("Error updating item qty:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (updateMaterialListItemQty):", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function deleteMaterialListItemService(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(id)) {
    return { success: false, error: "Invalid material list item ID format." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("material_list_items")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting material list item:", error);
      return { success: false, error: "Failed to delete material list item" };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (deleteMaterialListItem):", error);
    return { success: false, error: "Internal server error" };
  }
}

export async function deleteMaterialListService(id: string): Promise<{ success: boolean; error?: string }> {
  if (!isValidUUID(id)) {
    return { success: false, error: "Invalid material list ID format." };
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase
      .from("material_lists")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting material list:", error);
      return { success: false, error: "Failed to delete material list" };
    }

    return { success: true };
  } catch (error) {
    console.error("Service error (deleteMaterialList):", error);
    return { success: false, error: "Internal server error" };
  }
}

/**
 * Service: Add a new item to an existing material list
 */
export async function addMaterialListItemService(
  listId: string,
  item: {
    material_id?: string | null;
    name: string;
    cat?: string | null;
    brand?: string | null;
    unit: string;
    qty: number;
  }
): Promise<{ data?: MaterialListItem; error?: string }> {
  if (!isValidUUID(listId)) {
    return { error: "Invalid material list ID format." };
  }

  try {
    const supabase = await createClient();

    let matId = isValidUUID(item.material_id) ? item.material_id : null;
    let brand = item.brand?.trim() || null;
    let unit = item.unit?.trim() || "No";
    const cat = item.cat?.trim() || null;

    // If custom item (no material_id), automatically save into the main materials catalog
    if (!matId && item.name?.trim()) {
      try {
        const syncRes = await findOrCreateMaterialService({
          name: item.name,
          cat,
          brand,
          unit,
        });
        if (syncRes.data?.id) {
          matId = syncRes.data.id;
          if (!brand && syncRes.data.brand) brand = syncRes.data.brand;
          if (!unit && syncRes.data.unit) unit = syncRes.data.unit;
        }
      } catch (err) {
        console.warn("Failed to sync custom item to materials table:", err);
      }
    }

    const insertPayload: Record<string, unknown> = {
      list_id: listId,
      material_id: matId,
      name: item.name.trim(),
      brand,
      unit,
      qty: Number(item.qty) || 1,
      is_purchased: false,
    };

    if (item.cat) {
      insertPayload.cat = item.cat.trim();
    }

    const { data, error } = await supabase
      .from("material_list_items")
      .insert(insertPayload)
      .select("id, list_id, material_id, name, brand, unit, qty, is_purchased, created_at")
      .single();

    if (error) {
      if (error.message?.includes("cat")) {
        delete insertPayload.cat;
        const retryRes = await supabase
          .from("material_list_items")
          .insert(insertPayload)
          .select("id, list_id, material_id, name, brand, unit, qty, is_purchased, created_at")
          .single();
        if (retryRes.error) {
          return { error: retryRes.error.message };
        }
        return {
          data: {
            ...retryRes.data,
            cat: item.cat || null,
          } as MaterialListItem,
        };
      }
      return { error: error.message };
    }

    return {
      data: {
        ...data,
        cat: item.cat || null,
      } as MaterialListItem,
    };
  } catch (error) {
    console.error("Service error (addMaterialListItem):", error);
    return { error: "Internal server error" };
  }
}

/**
 * Service: Batch add multiple items to an existing material list
 */
export async function addMaterialListItemsBatchService(
  listId: string,
  items: {
    material_id?: string | null;
    name: string;
    cat?: string | null;
    brand?: string | null;
    unit: string;
    qty: number;
  }[]
): Promise<{ data?: MaterialListItem[]; error?: string }> {
  if (!isValidUUID(listId)) {
    return { error: "Invalid material list ID format." };
  }
  if (!items || items.length === 0) {
    return { data: [] };
  }

  try {
    const supabase = await createClient();

    // Ensure custom items are also saved to the main materials catalog
    const insertPayloads = await Promise.all(
      items.map(async (item) => {
        let matId = isValidUUID(item.material_id) ? item.material_id : null;
        let brand = item.brand?.trim() || null;
        let unit = item.unit?.trim() || "No";
        const cat = item.cat?.trim() || null;

        if (!matId && item.name?.trim()) {
          try {
            const syncRes = await findOrCreateMaterialService({
              name: item.name,
              cat,
              brand,
              unit,
            });
            if (syncRes.data?.id) {
              matId = syncRes.data.id;
              if (!brand && syncRes.data.brand) brand = syncRes.data.brand;
              if (!unit && syncRes.data.unit) unit = syncRes.data.unit;
            }
          } catch (err) {
            console.warn("Failed to sync custom item to materials table:", err);
          }
        }

        return {
          list_id: listId,
          material_id: matId,
          name: item.name.trim(),
          cat,
          brand,
          unit,
          qty: Math.max(1, Number(item.qty) || 1),
          is_purchased: false,
        };
      })
    );

    const { data, error } = await supabase
      .from("material_list_items")
      .insert(insertPayloads)
      .select("id, list_id, material_id, name, brand, unit, qty, is_purchased, created_at");

    if (error) {
      if (error.message?.includes("cat")) {
        const fallbacks = insertPayloads.map((item) => {
          const rest = { ...item };
          delete (rest as Partial<typeof item>).cat;
          return rest;
        });
        const retryRes = await supabase
          .from("material_list_items")
          .insert(fallbacks)
          .select("id, list_id, material_id, name, brand, unit, qty, is_purchased, created_at");

        if (retryRes.error) {
          return { error: retryRes.error.message };
        }
        return {
          data: (retryRes.data || []).map((row, idx) => ({
            ...row,
            cat: items[idx]?.cat || null,
          })) as MaterialListItem[],
        };
      }
      return { error: error.message };
    }

    return {
      data: (data || []).map((row, idx) => ({
        ...row,
        cat: items[idx]?.cat || null,
      })) as MaterialListItem[],
    };
  } catch (error) {
    console.error("Service error (addMaterialListItemsBatch):", error);
    return { error: "Internal server error" };
  }
}
