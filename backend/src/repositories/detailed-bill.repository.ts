import { prisma } from "../prisma/client.js";
import type { Prisma } from "@prisma/client";

export type BillingItemInput = {
  id?: string;
  head: string;
  description: string;
  name: string;
  rate: number;
  contractQty: number;
  openingQty: number;
};

const contractInclude = { items: { orderBy: { sortOrder: "asc" } } } satisfies Prisma.ProjectBillingContractInclude;

export const detailedBillRepository = {
  findContract(projectId: string) {
    return prisma.projectBillingContract.findUnique({ where: { projectId }, include: contractInclude });
  },

  /** A project's bills made from its setup, oldest first. */
  listDetailed(projectId: string) {
    return prisma.projectBillingEntry.findMany({
      where: { projectId, isDetailed: true },
      include: { lines: true },
      orderBy: { sortOrder: "asc" }
    });
  },

  /** Saves the setup and its items together — items missing from `items` are deleted. */
  saveContract(
    projectId: string,
    data: Omit<Prisma.ProjectBillingContractUncheckedCreateInput, "projectId" | "items">,
    items: BillingItemInput[]
  ) {
    return prisma.$transaction(async (tx) => {
      const contract = await tx.projectBillingContract.upsert({
        where: { projectId },
        create: { projectId, ...data },
        update: data
      });
      const keptIds = items.flatMap((item) => (item.id ? [item.id] : []));
      await tx.projectBillingItem.deleteMany({ where: { contractId: contract.id, id: { notIn: keptIds } } });
      for (const [sortOrder, { id, ...fields }] of items.entries()) {
        if (id) await tx.projectBillingItem.update({ where: { id }, data: { ...fields, sortOrder } });
        else await tx.projectBillingItem.create({ data: { ...fields, sortOrder, contractId: contract.id } });
      }
      return tx.projectBillingContract.findUniqueOrThrow({ where: { projectId }, include: contractInclude });
    });
  }
};
