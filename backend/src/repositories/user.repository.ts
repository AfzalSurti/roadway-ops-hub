import type { Prisma, Role } from "@prisma/client";
import { prisma } from "../prisma/client.js";

export const userRepository = {
  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  },
  findByUsername(username: string) {
    return prisma.user.findUnique({ where: { username } });
  },
  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },
  findEmployees() {
    return prisma.user.findMany({ where: { role: "EMPLOYEE" } });
  },
  findAdmins() {
    return prisma.user.findMany({ where: { role: "ADMIN" } });
  },
  async findIdsByRoles(roles: Role[]) {
    const users = await prisma.user.findMany({ where: { role: { in: roles } }, select: { id: true } });
    return users.map((user) => user.id);
  },
  async getEmployeeUsageSummary(id: string) {
    const [assignedTasks, submittedReports, comments, uploads] = await Promise.all([
      prisma.task.count({ where: { assignedToId: id } }),
      prisma.report.count({ where: { submittedById: id } }),
      prisma.comment.count({ where: { authorId: id } }),
      prisma.attachment.count({ where: { uploadedById: id } })
    ]);

    return {
      assignedTasks,
      submittedReports,
      comments,
      uploads
    };
  },
  create(data: Prisma.UserCreateInput) {
    return prisma.user.create({ data });
  },
  updateById(id: string, data: Prisma.UserUpdateInput | Record<string, unknown>) {
    return prisma.user.update({ where: { id }, data: data as Prisma.UserUpdateInput });
  },
  deleteById(id: string) {
    return prisma.user.delete({ where: { id } });
  }
};