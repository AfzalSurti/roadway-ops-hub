import { prisma } from "../prisma/client.js";
import { forbidden, notFound } from "../utils/errors.js";
import type { DesignEstimateInput } from "../validators/quotation.validator.js";

const include = { quotation: { select: { id: true, quotationNo: true, quotationDate: true, amount: true, status: true } } };

/** Detailed Design estimates are for the Quotation admin and the Detailed Design (DD) login only. */
function checkCategory(category: string | null) {
  if (category && category !== "DD") throw forbidden("Detailed Design estimates are for the Detailed Design login");
}

/** Detailed Design estimates: the project's quantities and the rates give the fee; the quotation is made from them. */
export const designEstimateService = {
  list(category: string | null) {
    checkCategory(category);
    return prisma.designEstimate.findMany({ include, orderBy: { updatedAt: "desc" } });
  },

  create(input: DesignEstimateInput, category: string | null) {
    checkCategory(category);
    return prisma.designEstimate.create({ data: input, include });
  },

  async update(id: string, input: DesignEstimateInput, category: string | null) {
    checkCategory(category);
    if (!(await prisma.designEstimate.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Estimate not found");
    return prisma.designEstimate.update({ where: { id }, data: input, include });
  },

  /** The quotation made from it stays. */
  async remove(id: string, category: string | null) {
    checkCategory(category);
    const { count } = await prisma.designEstimate.deleteMany({ where: { id } });
    if (!count) throw notFound("Estimate not found");
    return { deleted: true };
  }
};
