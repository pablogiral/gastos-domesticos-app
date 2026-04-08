# Gastos Domésticos

Aplicación web para gestionar ingresos y gastos de un hogar de forma simple:

- Registro y login con usuario/contraseña.
- CRUD de movimientos (ingreso/gasto, importe, fecha, categoría, subcategoría y notas).
- CRUD de categorías y subcategorías configurables por usuario.
- Importación masiva desde Excel (`.xlsx`/`.xls`).
- Dashboard con totales, filtros por fechas, agrupación (día/semana/mes) y gráficas.

## Stack

- Next.js 16 (App Router)
- Prisma + PostgreSQL (Neon)
- Recharts

## Arranque local

```bash
npm install
# 1) Copia variables y rellena tus credenciales de Neon
cp .env.example .env

# 2) Aplica esquema en la base
npm run db:deploy

# 3) (Opcional) crea usuario demo
npm run db:seed

# 4) Arranca
npm run dev
```

La app quedará en `http://localhost:3000`.

## Formato recomendado para importación Excel

El importador detecta columnas por nombre (no sensible a mayúsculas/acentos). Las más comunes:

- `tipo` (`ingreso` o `gasto`)
- `importe`
- `fecha`
- `categoria`
- `subcategoria`
- `comentario`

Si una categoría o subcategoría no existe, se crea automáticamente.

## Despliegue gratis (Vercel + Neon Postgres)

1. Crea un proyecto en Neon y copia dos URLs:
   - `DATABASE_URL`: URL **pooled** (host con `-pooler`).
   - `DIRECT_URL`: URL **directa** (host sin `-pooler`).
2. En Vercel, importa este repositorio.
3. Configura variables de entorno en Vercel:
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `SESSION_SECRET` (mínimo 32 caracteres aleatorios)
   - `DEMO_USERNAME` y `DEMO_PASSWORD` (opcional)
4. El proyecto ya incluye `vercel.json` con build:
   - `npm run vercel-build`
   - Este comando ejecuta `prisma migrate deploy` y luego `next build`.
5. Primer despliegue: al terminar, si quieres usuario demo, ejecuta desde tu terminal:

```bash
DATABASE_URL="..." DIRECT_URL="..." DEMO_USERNAME="demo" DEMO_PASSWORD="demo1234" npm run db:seed
```

## Scripts útiles

- `npm run db:deploy` aplica migraciones pendientes en Neon.
- `npm run db:migrate -- --name <nombre>` crea migraciones nuevas en desarrollo.
- `npm run db:seed` crea/actualiza el usuario demo.
