import { EntryType } from "@prisma/client";
import { addDays, format, startOfMonth, startOfWeek } from "date-fns";

import {
  createCategoryAction,
  createEntryAction,
  createSubcategoryAction,
  deleteCategoryAction,
  deleteEntryAction,
  deleteSubcategoryAction,
  logoutAction,
  updateCategoryAction,
  updateEntryAction,
  updateSubcategoryAction,
} from "@/app/actions";
import { DashboardCharts } from "@/components/dashboard-charts";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCentsToEuro } from "@/lib/money";

import styles from "./styles.module.css";

type Grouping = "day" | "week" | "month";

type DashboardPageProps = {
  searchParams?: Promise<{
    start?: string;
    end?: string;
    group?: Grouping;
    imported?: string;
    skipped?: string;
    error?: string;
  }>;
};

function parseDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed;
}

function toInputDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function resolveBucketDate(date: Date, group: Grouping): Date {
  if (group === "week") {
    return startOfWeek(date, { weekStartsOn: 1 });
  }
  if (group === "month") {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function bucketLabel(date: Date, group: Grouping): string {
  if (group === "week") return `Semana ${format(date, "dd/MM")}`;
  if (group === "month") return format(date, "MMM yyyy");
  return format(date, "dd MMM");
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const user = await requireUser();
  const params = (await searchParams) ?? {};

  const today = new Date();
  const startDate = parseDate(params.start, startOfMonth(today));
  const endDate = parseDate(params.end, today);
  const grouping: Grouping =
    params.group === "week" || params.group === "month" ? params.group : "day";

  const entries = await db.entry.findMany({
    where: {
      userId: user.id,
      date: {
        gte: startDate,
        lt: addDays(endDate, 1),
      },
    },
    include: {
      category: true,
      subcategory: true,
    },
    orderBy: {
      date: "desc",
    },
  });

  const categories = await db.category.findMany({
    where: { userId: user.id },
    include: {
      subcategories: {
        orderBy: { name: "asc" },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  const trendMap = new Map<string, { label: string; income: number; expense: number }>();
  const categoryExpenseMap = new Map<string, { name: string; total: number; color: string }>();

  let totalIncome = 0;
  let totalExpense = 0;

  for (const entry of entries) {
    if (entry.type === EntryType.INCOME) {
      totalIncome += entry.amountCents;
    } else {
      totalExpense += entry.amountCents;
    }

    const bucketDate = resolveBucketDate(entry.date, grouping);
    const bucketKey = bucketDate.toISOString();
    const bucket = trendMap.get(bucketKey) ?? {
      label: bucketLabel(bucketDate, grouping),
      income: 0,
      expense: 0,
    };

    if (entry.type === EntryType.INCOME) {
      bucket.income += entry.amountCents / 100;
    } else {
      bucket.expense += entry.amountCents / 100;
    }
    trendMap.set(bucketKey, bucket);

    if (entry.type === EntryType.EXPENSE) {
      const categoryName = entry.category?.name ?? "Sin categoría";
      const categoryColor = entry.category?.color ?? "#d7b57c";
      const item = categoryExpenseMap.get(categoryName) ?? {
        name: categoryName,
        total: 0,
        color: categoryColor,
      };
      item.total += entry.amountCents / 100;
      categoryExpenseMap.set(categoryName, item);
    }
  }

  const trend = [...trendMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, value]) => value);

  const expenseByCategory = [...categoryExpenseMap.values()].sort(
    (a, b) => b.total - a.total,
  );

  const balance = totalIncome - totalExpense;
  const imported = params.imported ? Number(params.imported) : null;
  const skipped = params.skipped ? Number(params.skipped) : null;
  const importError = params.error ? decodeURIComponent(params.error) : null;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Panel de control</p>
          <h1>Tu economía doméstica, de un vistazo</h1>
          <p className={styles.subtitle}>
            Usuario: <strong>{user.username}</strong>
          </p>
        </div>
        <form action={logoutAction}>
          <button className={styles.secondaryButton} type="submit">
            Cerrar sesión
          </button>
        </form>
      </header>

      <section className={styles.filters}>
        <form className={styles.filterForm} method="get">
          <label>
            Desde
            <input type="date" name="start" defaultValue={toInputDate(startDate)} />
          </label>
          <label>
            Hasta
            <input type="date" name="end" defaultValue={toInputDate(endDate)} />
          </label>
          <label>
            Agrupar por
            <select name="group" defaultValue={grouping}>
              <option value="day">Día</option>
              <option value="week">Semana</option>
              <option value="month">Mes</option>
            </select>
          </label>
          <button className={styles.primaryButton} type="submit">
            Aplicar filtros
          </button>
        </form>
      </section>

      <section className={styles.metrics}>
        <article className={styles.metricCard}>
          <p>Ingresos</p>
          <h2>{formatCentsToEuro(totalIncome)}</h2>
        </article>
        <article className={styles.metricCard}>
          <p>Gastos</p>
          <h2>{formatCentsToEuro(totalExpense)}</h2>
        </article>
        <article className={styles.metricCard}>
          <p>Balance</p>
          <h2 className={balance >= 0 ? styles.positive : styles.negative}>
            {formatCentsToEuro(balance)}
          </h2>
        </article>
        <article className={styles.metricCard}>
          <p>Movimientos</p>
          <h2>{entries.length}</h2>
        </article>
      </section>

      <section className={styles.charts}>
        <article className={styles.chartCard}>
          <h3>Evolución de ingresos y gastos</h3>
          <DashboardCharts
            trend={
              trend.length > 0
                ? trend
                : [{ label: "Sin datos", income: 0, expense: 0 }]
            }
            byCategory={
              expenseByCategory.length > 0
                ? expenseByCategory
                : [{ name: "Sin gastos", total: 1, color: "#eadfce" }]
            }
          />
        </article>
        <article className={styles.chartLegend}>
          <h3>Gasto por categoría</h3>
          <ul>
            {expenseByCategory.length > 0 ? (
              expenseByCategory.map((item) => (
                <li key={item.name}>
                  <span style={{ backgroundColor: item.color }} />
                  <strong>{item.name}</strong>
                  <em>{item.total.toLocaleString("es-ES")} €</em>
                </li>
              ))
            ) : (
              <li>No hay gastos en el rango seleccionado.</li>
            )}
          </ul>
        </article>
      </section>

      <section className={styles.grid}>
        <article className={styles.panel}>
          <h3>Nuevo movimiento</h3>
          <form className={styles.entryForm} action={createEntryAction}>
            <label>
              Tipo
              <select name="type" defaultValue="EXPENSE">
                <option value="EXPENSE">Gasto</option>
                <option value="INCOME">Ingreso</option>
              </select>
            </label>
            <label>
              Importe (€)
              <input name="amount" type="text" required placeholder="59,90" />
            </label>
            <label>
              Fecha
              <input name="date" type="date" required defaultValue={toInputDate(today)} />
            </label>
            <label>
              Categoría
              <select name="categoryId" defaultValue="">
                <option value="">Sin categoría</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subcategoría
              <select name="subcategoryId" defaultValue="">
                <option value="">Sin subcategoría</option>
                {categories.flatMap((category) =>
                  category.subcategories.map((subcategory) => (
                    <option key={subcategory.id} value={subcategory.id}>
                      {category.name} / {subcategory.name}
                    </option>
                  )),
                )}
              </select>
            </label>
            <label className={styles.fullWidth}>
              Comentarios
              <textarea name="notes" rows={2} placeholder="Notas opcionales" />
            </label>
            <button className={styles.primaryButton} type="submit">
              Guardar movimiento
            </button>
          </form>

          <h3 className={styles.sectionTitle}>Movimientos registrados</h3>
          <div className={styles.entryList}>
            {entries.length === 0 ? (
              <p>No hay movimientos para este periodo.</p>
            ) : (
              entries.map((entry) => (
                <div className={styles.entryItem} key={entry.id}>
                  <div className={styles.entryHead}>
                    <span
                      className={
                        entry.type === EntryType.INCOME
                          ? styles.incomeBadge
                          : styles.expenseBadge
                      }
                    >
                      {entry.type === EntryType.INCOME ? "Ingreso" : "Gasto"}
                    </span>
                    <p>{format(entry.date, "dd/MM/yyyy")}</p>
                    <strong>
                      {entry.type === EntryType.INCOME ? "+" : "-"}
                      {formatCentsToEuro(entry.amountCents)}
                    </strong>
                  </div>

                  <p className={styles.entryMeta}>
                    {entry.category?.name ?? "Sin categoría"}
                    {entry.subcategory ? ` / ${entry.subcategory.name}` : ""}
                    {entry.notes ? ` · ${entry.notes}` : ""}
                  </p>

                  <div className={styles.entryActions}>
                    <details>
                      <summary>Editar</summary>
                      <form className={styles.inlineForm} action={updateEntryAction}>
                        <input type="hidden" name="id" value={entry.id} />
                        <select name="type" defaultValue={entry.type}>
                          <option value="EXPENSE">Gasto</option>
                          <option value="INCOME">Ingreso</option>
                        </select>
                        <input
                          name="amount"
                          defaultValue={(entry.amountCents / 100).toFixed(2)}
                          required
                        />
                        <input
                          name="date"
                          type="date"
                          defaultValue={toInputDate(entry.date)}
                          required
                        />
                        <select name="categoryId" defaultValue={entry.categoryId ?? ""}>
                          <option value="">Sin categoría</option>
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                        <select name="subcategoryId" defaultValue={entry.subcategoryId ?? ""}>
                          <option value="">Sin subcategoría</option>
                          {categories.flatMap((category) =>
                            category.subcategories.map((subcategory) => (
                              <option key={subcategory.id} value={subcategory.id}>
                                {category.name} / {subcategory.name}
                              </option>
                            )),
                          )}
                        </select>
                        <input
                          name="notes"
                          defaultValue={entry.notes ?? ""}
                          placeholder="Comentarios"
                        />
                        <button className={styles.secondaryButton} type="submit">
                          Actualizar
                        </button>
                      </form>
                    </details>
                    <form action={deleteEntryAction}>
                      <input type="hidden" name="id" value={entry.id} />
                      <button className={styles.dangerButton} type="submit">
                        Borrar
                      </button>
                    </form>
                  </div>
                </div>
              ))
            )}
          </div>
        </article>

        <aside className={styles.sideColumn}>
          <article className={styles.panel}>
            <h3>Categorías y subcategorías</h3>
            <form className={styles.simpleForm} action={createCategoryAction}>
              <input name="name" placeholder="Nueva categoría" required />
              <button className={styles.primaryButton} type="submit">
                Añadir categoría
              </button>
            </form>

            <div className={styles.categoryList}>
              {categories.map((category) => (
                <div className={styles.categoryItem} key={category.id}>
                  <form className={styles.inlineForm} action={updateCategoryAction}>
                    <input type="hidden" name="id" value={category.id} />
                    <input name="name" defaultValue={category.name} required />
                    <button className={styles.secondaryButton} type="submit">
                      Guardar
                    </button>
                  </form>
                  <form action={deleteCategoryAction}>
                    <input type="hidden" name="id" value={category.id} />
                    <button className={styles.dangerButton} type="submit">
                      Eliminar
                    </button>
                  </form>

                  <form className={styles.inlineForm} action={createSubcategoryAction}>
                    <input type="hidden" name="categoryId" value={category.id} />
                    <input name="name" placeholder={`Subcategoría de ${category.name}`} required />
                    <button className={styles.secondaryButton} type="submit">
                      Añadir subcategoría
                    </button>
                  </form>

                  <ul className={styles.subcategoryList}>
                    {category.subcategories.map((subcategory) => (
                      <li key={subcategory.id}>
                        <form className={styles.inlineForm} action={updateSubcategoryAction}>
                          <input type="hidden" name="id" value={subcategory.id} />
                          <input name="name" defaultValue={subcategory.name} required />
                          <button className={styles.secondaryButton} type="submit">
                            Guardar
                          </button>
                        </form>
                        <form action={deleteSubcategoryAction}>
                          <input type="hidden" name="id" value={subcategory.id} />
                          <button className={styles.dangerButton} type="submit">
                            Eliminar
                          </button>
                        </form>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </article>

          <article className={styles.panel}>
            <h3>Importar desde Excel</h3>
            <p className={styles.importHint}>
              Columnas soportadas: tipo, importe, fecha, categoría, subcategoría
              y comentario.
            </p>
            <form
              className={styles.simpleForm}
              action="/api/import"
              method="post"
              encType="multipart/form-data"
            >
              <input type="file" name="file" accept=".xlsx,.xls" required />
              <button className={styles.primaryButton} type="submit">
                Importar archivo
              </button>
            </form>
            {imported !== null ? (
              <p className={styles.successMessage}>
                Importación completada: {imported} filas creadas, {skipped ?? 0} omitidas.
              </p>
            ) : null}
            {importError ? <p className={styles.errorMessage}>{importError}</p> : null}
          </article>
        </aside>
      </section>
    </main>
  );
}
