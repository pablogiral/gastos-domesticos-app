import { EntryType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";

import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseAmountToCents } from "@/lib/money";

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

function parseDateCell(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return new Date(parsed.y, parsed.m - 1, parsed.d);
    }
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    const split = trimmed.split(/[/-]/);
    if (split.length === 3) {
      const [first, second, third] = split.map((item) => Number.parseInt(item, 10));
      if (split[0].length <= 2 && split[1].length <= 2) {
        const year = third < 100 ? 2000 + third : third;
        const date = new Date(year, second - 1, first);
        if (!Number.isNaN(date.getTime())) return date;
      }
    }

    const fallback = new Date(trimmed);
    if (!Number.isNaN(fallback.getTime())) {
      return new Date(
        fallback.getFullYear(),
        fallback.getMonth(),
        fallback.getDate(),
      );
    }
  }

  return null;
}

function getRawValue(
  row: Record<string, unknown>,
  aliases: string[],
): unknown {
  const entries = Object.entries(row);
  for (const [key, value] of entries) {
    const normalizedKey = normalizeHeader(key);
    if (aliases.includes(normalizedKey)) {
      return value;
    }
  }
  return null;
}

function getTextValue(row: Record<string, unknown>, aliases: string[]): string | null {
  const value = getRawValue(row, aliases);
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();
  return null;
}

function resolveType(value: string | null, amountCents: number): EntryType {
  if (!value) {
    return amountCents < 0 ? EntryType.EXPENSE : EntryType.INCOME;
  }

  const normalized = normalizeHeader(value);
  if (
    normalized.includes("ingreso") ||
    normalized.includes("income") ||
    normalized.includes("nomina")
  ) {
    return EntryType.INCOME;
  }
  if (
    normalized.includes("gasto") ||
    normalized.includes("expense") ||
    normalized.includes("pago")
  ) {
    return EntryType.EXPENSE;
  }
  return amountCents < 0 ? EntryType.EXPENSE : EntryType.INCOME;
}

function redirectWithParams(request: NextRequest, params: Record<string, string>) {
  const target = new URL("/dashboard", request.url);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  return NextResponse.redirect(target);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/auth", request.url));
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return redirectWithParams(request, { error: "No se encontró ningún archivo" });
  }

  try {
    const bytes = await file.arrayBuffer();
    const workbook = XLSX.read(bytes, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    const sheet = firstSheetName ? workbook.Sheets[firstSheetName] : null;

    if (!sheet) {
      return redirectWithParams(request, {
        error: "El archivo Excel no contiene hojas válidas",
      });
    }

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: "",
      raw: true,
    });

    if (rows.length === 0) {
      return redirectWithParams(request, { error: "El archivo no tiene filas" });
    }

    const existingCategories = await db.category.findMany({
      where: { userId: user.id },
      include: { subcategories: true },
    });

    const categoryByName = new Map<string, { id: string; color: string }>();
    const subcategoryByCategory = new Map<string, Map<string, string>>();

    for (const category of existingCategories) {
      categoryByName.set(normalizeHeader(category.name), {
        id: category.id,
        color: category.color,
      });
      const subMap = new Map<string, string>();
      for (const subcategory of category.subcategories) {
        subMap.set(normalizeHeader(subcategory.name), subcategory.id);
      }
      subcategoryByCategory.set(category.id, subMap);
    }

    let imported = 0;
    let skipped = 0;

    for (const row of rows) {
      const amountRaw =
        getTextValue(row, ["importe", "monto", "amount", "cantidad", "valor"]) ?? "";
      const dateRaw = getRawValue(row, ["fecha", "date", "dia"]);
      const typeRaw = getTextValue(row, ["tipo", "type", "movimiento"]);
      const categoryRaw =
        getTextValue(row, ["categoria", "category", "grupo"]) ?? "Sin categoría";
      const subcategoryRaw = getTextValue(row, ["subcategoria", "subcategory", "detalle"]);
      const notesRaw = getTextValue(row, [
        "comentario",
        "comentarios",
        "nota",
        "notas",
        "descripcion",
        "description",
      ]);

      const amountCents = parseAmountToCents(amountRaw);
      const date = parseDateCell(dateRaw);

      if (amountCents === null || !date) {
        skipped += 1;
        continue;
      }

      const entryType = resolveType(typeRaw, amountCents);
      const categoryName = categoryRaw.trim() || "Sin categoría";
      const normalizedCategory = normalizeHeader(categoryName);

      let category = categoryByName.get(normalizedCategory);
      if (!category) {
        const createdCategory = await db.category.create({
          data: {
            userId: user.id,
            name: categoryName,
            color: "#d7b57c",
          },
        });
        category = { id: createdCategory.id, color: createdCategory.color };
        categoryByName.set(normalizedCategory, category);
        subcategoryByCategory.set(createdCategory.id, new Map());
      }

      let subcategoryId: string | null = null;
      const normalizedSubcategory = subcategoryRaw
        ? normalizeHeader(subcategoryRaw)
        : "";

      if (normalizedSubcategory) {
        const currentMap =
          subcategoryByCategory.get(category.id) ?? new Map<string, string>();
        subcategoryId = currentMap.get(normalizedSubcategory) ?? null;
        if (!subcategoryId) {
          const createdSubcategory = await db.subcategory.create({
            data: {
              userId: user.id,
              categoryId: category.id,
              name: subcategoryRaw as string,
            },
          });
          subcategoryId = createdSubcategory.id;
          currentMap.set(normalizedSubcategory, subcategoryId);
          subcategoryByCategory.set(category.id, currentMap);
        }
      }

      await db.entry.create({
        data: {
          userId: user.id,
          type: entryType,
          amountCents: Math.abs(amountCents),
          date,
          notes: notesRaw || null,
          categoryId: category.id,
          subcategoryId,
        },
      });
      imported += 1;
    }

    return redirectWithParams(request, {
      imported: String(imported),
      skipped: String(skipped),
    });
  } catch {
    return redirectWithParams(request, {
      error: "No se pudo procesar el archivo. Revisa el formato de columnas.",
    });
  }
}
