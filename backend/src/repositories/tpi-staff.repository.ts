import { prisma } from "../prisma/client.js";

export const tpiStaffRepository = {
  list() {
    return prisma.tpiStaffMember.findMany({ orderBy: [{ srNo: { sort: "asc", nulls: "last" } }, { name: "asc" }] });
  },

  findById(id: string) {
    return prisma.tpiStaffMember.findUnique({ where: { id } });
  },

  findByNameKey(nameKey: string) {
    return prisma.tpiStaffMember.findUnique({ where: { nameKey } });
  },

  create(data: { name: string; nameKey: string; designation: string; srNo: number | null; remark?: string }) {
    return prisma.tpiStaffMember.create({ data });
  },

  update(id: string, data: { name?: string; nameKey?: string; designation?: string; srNo?: number | null; remark?: string }) {
    return prisma.tpiStaffMember.update({ where: { id }, data });
  },

  delete(id: string) {
    return prisma.tpiStaffMember.delete({ where: { id } });
  },

  maxSrNo() {
    return prisma.tpiStaffMember.aggregate({ _max: { srNo: true } }).then((r) => r._max.srNo ?? 0);
  }
};
