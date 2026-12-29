import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

/**
 * Creates the quotation login of one service: DD (Detailed Design, the default) or FH (Field Highway Testing),
 * given as the first argument. It works on that service's quotations only.
 * The new random password is shown once here and kept nowhere else.
 */
async function main() {
  const prisma = new PrismaClient();

  try {
    const logins: Record<string, { email: string; name: string }> = {
      DD: { email: "dd.quotation@sankalp.com", name: "Detailed Design Quotation" },
      FH: { email: "fh.quotation@sankalp.com", name: "Field Highway Testing Quotation" }
    };
    const category = (process.argv[2] ?? "DD").toUpperCase();
    const login = logins[category];
    if (!login) throw new Error(`No quotation login for ${category}: use one of ${Object.keys(logins).join(", ")}`);
    const { email, name } = login;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      console.log(`${name} user already exists (${existing.email}). Bootstrap skipped.`);
      return;
    }

    const password = randomBytes(9).toString("base64url");
    await prisma.user.create({
      data: {
        email,
        name,
        role: "QUOTATION",
        quotationCategory: category,
        passwordHash: await bcrypt.hash(password, 10)
      }
    });

    console.log(`${name} user created\n  Email:    ${email}\n  Password: ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
