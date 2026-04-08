import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const starterCategories = [
  "Alimentación",
  "Hogar",
  "Transporte",
  "Ocio",
  "Salud",
  "Nómina",
];

function pickColor(seed) {
  const colors = ["#ffb86f", "#ff7a90", "#67b7dc", "#74d6a7", "#f7db6a", "#b08cff"];
  const hash = seed.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

async function main() {
  const username = (process.env.DEMO_USERNAME ?? "demo").trim().toLowerCase();
  const password = process.env.DEMO_PASSWORD ?? "demo1234";

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await db.user.upsert({
    where: { username },
    update: { passwordHash },
    create: {
      username,
      passwordHash,
    },
  });

  await db.category.createMany({
    data: starterCategories.map((name) => ({
      userId: user.id,
      name,
      color: pickColor(name),
    })),
    skipDuplicates: true,
  });

  console.log(`Demo user preparado: ${username}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
