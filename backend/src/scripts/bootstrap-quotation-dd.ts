import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

/**
 * Creates the Detailed Design quotation login: it works on DD quotations and estimates only.
 * The new random password is shown once here and kept nowhere else.
 */
async function main() {
  const prisma = new PrismaClient();

  try {
    const email = "dd.quotation@sankalp.com";

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`Detailed Design quotation user already exists (${existing.email}). Bootstrap skipped.`);
      return;
    }

    const password = randomBytes(9).toString("base64url");
    await prisma.user.create({
      data: {
        email,
        name: "Detailed Design Quotation",
        role: "QUOTATION",
        quotationCategory: "DD",
        passwordHash: await bcrypt.hash(password, 10)
      }
    });

    console.log(`Detailed Design quotation user created\n  Email:    ${email}\n  Password: ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
