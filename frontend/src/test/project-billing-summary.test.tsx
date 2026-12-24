/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the summary reads */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ProjectBillingSummarySection } from "@/components/hod/ProjectBillingSummarySection";
import { api } from "@/lib/api";

const row = (projectNumber: string, projectName: string, totalAmount: number) =>
  ({
    projectId: projectNumber,
    projectNumber,
    projectName,
    billsCount: 2,
    billsPassedCount: 1,
    billsRemainingCount: 1,
    basicAmountClaimed: 0,
    totalAmount,
    chequeAmount: 0,
    remainingAmount: totalAmount
  }) as any;

it("filters the projects by their project number and totals only the ones shown", async () => {
  vi.spyOn(api, "getProjectBillingSummary").mockResolvedValue({
    rows: [row("GSAE2501R", "Adilabad", 100), row("GSIE2401R", "Pimpri", 50), row("GSIE2301R", "Jharkhand", 25)],
    grandTotal: {} as any
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ProjectBillingSummarySection onSelectProject={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  expect(await screen.findByText("Total (3 projects)")).toBeInTheDocument();
  expect(screen.getAllByText("175")).toHaveLength(2);

  fireEvent.change(screen.getByLabelText("Department"), { target: { value: "IE" } });
  expect(screen.getByText("Total (2 projects)")).toBeInTheDocument();
  expect(screen.queryByText("Adilabad")).not.toBeInTheDocument();
  expect(screen.getAllByText("75")).toHaveLength(2);

  fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "pimpri" } });
  expect(screen.getByText("Total (1 projects)")).toBeInTheDocument();
});
