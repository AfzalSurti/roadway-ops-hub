import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

/**
 * Creates the Data Sharing admin login, which sees and controls every link.
 * The new random password is shown once here and kept nowhere else.
 */
async function main() {
  const prisma = new PrismaClient();

  try {
    const email = "datasharing@sankalp.com";
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`Data Sharing Admin already exists (${existing.email}). Bootstrap skipped.`);
      return;
    }

    const password = randomBytes(9).toString("base64url");
    await prisma.user.create({
      data: { email, name: "Data Sharing Admin", role: "DATA_SHARING", passwordHash: await bcrypt.hash(password, 10) }
    });

    console.log(`Data Sharing Admin created\n  Email:    ${email}\n  Password: ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
