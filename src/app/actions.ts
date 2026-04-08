"use server";

import { EntryType, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createSession,
  destroySession,
  hashPassword,
  normalizeUsername,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import { db } from "@/lib/db";
import { parseAmountToCents } from "@/lib/money";

const CATEGORY_COLORS = [
  "#ffb86f",
  "#ff7a90",
  "#67b7dc",
  "#74d6a7",
  "#f7db6a",
  "#b08cff",
];

function pickColor(seed: string): string {
  const hash = seed.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length];
}

function toDate(value: string): Date | null {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function optionalText(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function optionalId(value: FormDataEntryValue | null): string | null {
  const parsed = optionalText(value);
  return parsed ?? null;
}

function resolveEntryType(typeInput: string, amountCents: number): EntryType {
  if (typeInput === "INCOME") return EntryType.INCOME;
  if (typeInput === "EXPENSE") return EntryType.EXPENSE;
  return amountCents >= 0 ? EntryType.INCOME : EntryType.EXPENSE;
}

async function validateCategoryAndSubcategory(
  userId: string,
  categoryId: string | null,
  subcategoryId: string | null,
): Promise<{ categoryId: string | null; subcategoryId: string | null }> {
  if (!categoryId && subcategoryId) {
    return { categoryId: null, subcategoryId: null };
  }

  if (categoryId) {
    const category = await db.category.findFirst({
      where: { id: categoryId, userId },
    });

    if (!category) {
      return { categoryId: null, subcategoryId: null };
    }
  }

  if (subcategoryId) {
    const subcategory = await db.subcategory.findFirst({
      where: {
        id: subcategoryId,
        userId,
        ...(categoryId ? { categoryId } : {}),
      },
    });

    if (!subcategory) {
      return { categoryId, subcategoryId: null };
    }
  }

  return { categoryId, subcategoryId };
}

export async function registerAction(formData: FormData): Promise<void> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");

  if (username.length < 3 || password.length < 6) {
    redirect("/auth?tab=register&error=usuario_o_password_invalido");
  }

  if (password !== passwordConfirm) {
    redirect("/auth?tab=register&error=passwords_no_coinciden");
  }

  const existing = await db.user.findUnique({ where: { username } });
  if (existing) {
    redirect("/auth?tab=register&error=usuario_ya_existe");
  }

  const passwordHash = await hashPassword(password);
  const user = await db.user.create({
    data: {
      username,
      passwordHash,
    },
  });

  const starterCategories = [
    "Alimentación",
    "Hogar",
    "Transporte",
    "Ocio",
    "Salud",
    "Nómina",
  ];

  await db.category.createMany({
    data: starterCategories.map((name) => ({
      userId: user.id,
      name,
      color: pickColor(name),
    })),
  });

  await createSession(user.id);
  redirect("/dashboard");
}

export async function loginAction(formData: FormData): Promise<void> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const password = String(formData.get("password") ?? "");

  const user = await db.user.findUnique({ where: { username } });

  if (!user) {
    redirect("/auth?error=credenciales_invalidas");
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    redirect("/auth?error=credenciales_invalidas");
  }

  await createSession(user.id);
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/auth");
}

export async function createCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const name = optionalText(formData.get("name"));

  if (!name) {
    revalidatePath("/dashboard");
    return;
  }

  try {
    await db.category.create({
      data: {
        userId: user.id,
        name,
        color: pickColor(name),
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
      throw error;
    }
  }

  revalidatePath("/dashboard");
}

export async function updateCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  const name = optionalText(formData.get("name"));

  if (!id || !name) {
    revalidatePath("/dashboard");
    return;
  }

  await db.category.updateMany({
    where: {
      id,
      userId: user.id,
    },
    data: {
      name,
      color: pickColor(name),
    },
  });

  revalidatePath("/dashboard");
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  if (!id) {
    revalidatePath("/dashboard");
    return;
  }

  await db.category.deleteMany({
    where: {
      id,
      userId: user.id,
    },
  });

  revalidatePath("/dashboard");
}

export async function createSubcategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const categoryId = optionalId(formData.get("categoryId"));
  const name = optionalText(formData.get("name"));

  if (!categoryId || !name) {
    revalidatePath("/dashboard");
    return;
  }

  const category = await db.category.findFirst({
    where: { id: categoryId, userId: user.id },
  });

  if (!category) {
    revalidatePath("/dashboard");
    return;
  }

  try {
    await db.subcategory.create({
      data: {
        userId: user.id,
        categoryId,
        name,
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
      throw error;
    }
  }

  revalidatePath("/dashboard");
}

export async function updateSubcategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  const name = optionalText(formData.get("name"));

  if (!id || !name) {
    revalidatePath("/dashboard");
    return;
  }

  await db.subcategory.updateMany({
    where: { id, userId: user.id },
    data: { name },
  });

  revalidatePath("/dashboard");
}

export async function deleteSubcategoryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  if (!id) {
    revalidatePath("/dashboard");
    return;
  }

  await db.subcategory.deleteMany({
    where: { id, userId: user.id },
  });

  revalidatePath("/dashboard");
}

export async function createEntryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const typeInput = String(formData.get("type") ?? "EXPENSE");
  const amountRaw = String(formData.get("amount") ?? "");
  const dateRaw = String(formData.get("date") ?? "");
  const notes = optionalText(formData.get("notes"));
  const categoryId = optionalId(formData.get("categoryId"));
  const subcategoryId = optionalId(formData.get("subcategoryId"));

  const amountCents = parseAmountToCents(amountRaw);
  const date = toDate(dateRaw);

  if (amountCents === null || !date) {
    revalidatePath("/dashboard");
    return;
  }

  const type = resolveEntryType(typeInput, amountCents);
  const relationIds = await validateCategoryAndSubcategory(
    user.id,
    categoryId,
    subcategoryId,
  );

  await db.entry.create({
    data: {
      userId: user.id,
      type,
      amountCents: Math.abs(amountCents),
      date,
      notes,
      ...relationIds,
    },
  });

  revalidatePath("/dashboard");
}

export async function updateEntryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  const typeInput = String(formData.get("type") ?? "EXPENSE");
  const amountRaw = String(formData.get("amount") ?? "");
  const dateRaw = String(formData.get("date") ?? "");
  const notes = optionalText(formData.get("notes"));
  const categoryId = optionalId(formData.get("categoryId"));
  const subcategoryId = optionalId(formData.get("subcategoryId"));

  const amountCents = parseAmountToCents(amountRaw);
  const date = toDate(dateRaw);

  if (!id || amountCents === null || !date) {
    revalidatePath("/dashboard");
    return;
  }

  const type = resolveEntryType(typeInput, amountCents);
  const relationIds = await validateCategoryAndSubcategory(
    user.id,
    categoryId,
    subcategoryId,
  );

  await db.entry.updateMany({
    where: {
      id,
      userId: user.id,
    },
    data: {
      type,
      amountCents: Math.abs(amountCents),
      date,
      notes,
      ...relationIds,
    },
  });

  revalidatePath("/dashboard");
}

export async function deleteEntryAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = optionalId(formData.get("id"));
  if (!id) {
    revalidatePath("/dashboard");
    return;
  }

  await db.entry.deleteMany({
    where: {
      id,
      userId: user.id,
    },
  });

  revalidatePath("/dashboard");
}
