import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";

/** Saves the "To," block and our GST No. printed on every bill of a project, then reloads the project. */
export function useSaveBillDetails(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (details: { billTo: string; gstNumber: string }) => api.saveBillDetails(projectId, details),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["billing-project-detail", projectId] });
      toast.success("Saved for all bills of this project");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save")
  });
}
