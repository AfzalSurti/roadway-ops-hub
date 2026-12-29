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
    const old = await prisma.designEstimate.findUnique({ where: { id }, select: { quotation: { select: { id: true, fees: true } } } });
    if (!old) throw notFound("Estimate not found");
    if (old.quotation) {
      // Its quotation keeps the same fee: the first fee line is the estimate's.
      const fees = old.quotation.fees as Array<{ description: string; amount: number }>;
      const synced = fees.length ? [{ ...fees[0], amount: input.quotedFee }, ...fees.slice(1)] : [{ description: "", amount: input.quotedFee }];
      await prisma.quotation.update({
        where: { id: old.quotation.id },
        data: { fees: synced, amount: synced.reduce((sum, fee) => sum + fee.amount, 0) }
      });
    }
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
