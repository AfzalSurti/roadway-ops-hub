import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ProjectBrowser, projectCodeParts } from "@/components/ProjectBrowser";

it("reads company, unit, department, year and work type from a project number", () => {
  expect(projectCodeParts("GSAE1802R")).toEqual({ company: "G", unit: "S", department: "AE", year: "18", workType: "R" });
  expect(projectCodeParts("gsie2201r ")).toEqual({ company: "G", unit: "S", department: "IE", year: "22", workType: "R" });
  expect(projectCodeParts("1")).toEqual({ company: "", unit: "", department: "", year: "", workType: "" });
});

it("filters the projects by department and search, and opens one when clicked", () => {
  const projects = [
    { id: "a", name: "Dhanera", projectNumber: "GSAE1802R", contractValue: 1 },
    { id: "b", name: "Adilabad", projectNumber: "GSIE2201R", contractValue: 2 },
    { id: "c", name: "Palanpur", projectNumber: "GSAE2201R", contractValue: 3 }
  ];
  const open = vi.fn();
  render(
    <MemoryRouter>
      <ProjectBrowser projects={projects} loading={false} onOpen={open} />
    </MemoryRouter>
  );
  expect(screen.getByText("Showing 3 of 3 projects.", { exact: false })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Department"), { target: { value: "AE" } });
  expect(screen.queryByText("Adilabad")).toBeNull();
  expect(screen.getByText("Dhanera")).toBeInTheDocument();
  expect(screen.getByText("Palanpur")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "palan" } });
  expect(screen.queryByText("Dhanera")).toBeNull();

  fireEvent.click(screen.getByText("Palanpur"));
  expect(open).toHaveBeenCalledWith("c");
});
