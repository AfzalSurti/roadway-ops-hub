import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

/** Creates the Quotation login with a new random password, shown once here and kept nowhere else. */
async function main() {
  const prisma = new PrismaClient();

  try {
    const email = "quotation@sankalp.com";

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`Quotation user already exists (${existing.email}). Bootstrap skipped.`);
      return;
    }

    const password = randomBytes(9).toString("base64url");
    await prisma.user.create({
      data: { email, name: "Quotation Manager", role: "QUOTATION", passwordHash: await bcrypt.hash(password, 10) }
    });

    console.log(`Quotation user created\n  Email:    ${email}\n  Password: ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
