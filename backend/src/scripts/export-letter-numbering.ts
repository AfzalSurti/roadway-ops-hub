import { writeFileSync } from "fs";
import { PrismaClient } from "@prisma/client";

function getArgValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : undefined;
}

async function main() {
  const prisma = new PrismaClient();
  const outPath = getArgValue("out") || "letter-numbering-export.json";

  try {
    const projects = await prisma.letterProject.findMany({
      include: {
        linkedProject: { select: { name: true } },
        letters: {
          orderBy: { sortOrder: "asc" },
          include: { referredToUser: { select: { name: true, email: true } } }
        }
      },
      orderBy: { projectNumber: "asc" }
    });

    const data = projects.map((project) => ({
      projectNumber: project.projectNumber,
      projectCode: project.projectCode,
      shortName: project.shortName,
      fullName: project.fullName,
      projectCoordinator: project.projectCoordinator,
      projectEngineer: project.projectEngineer,
      linkedProjectName: project.linkedProject?.name ?? null,
      letters: project.letters.map((letter) => ({
        sortOrder: letter.sortOrder,
        serialLabel: letter.serialLabel,
        letterDate: letter.letterDate,
        letterNumber: letter.letterNumber,
        category: letter.category,
        sentBy: letter.sentBy,
        sentTo: letter.sentTo,
        subject: letter.subject,
        ccTo: letter.ccTo,
        referredTo: letter.referredTo,
        referredToUserEmail: letter.referredToUser?.email ?? null,
        subjectCategory: letter.subjectCategory,
        letterLinkUrl: letter.letterLinkUrl,
        outwardSequence: letter.outwardSequence,
        needsReply: letter.needsReply,
        repliedAt: letter.repliedAt,
        replyOfSerial: letter.replyOfSerial,
        remark: letter.remark,
        actionType: letter.actionType,
        actionStatus: letter.actionStatus,
        employeeRemark: letter.employeeRemark
      }))
    }));

    writeFileSync(outPath, JSON.stringify(data, null, 2), "utf8");
    const totalLetters = data.reduce((sum, p) => sum + p.letters.length, 0);
    console.log(`Exported ${data.length} project(s), ${totalLetters} letter(s) to ${outPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
