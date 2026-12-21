import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";

/** Saves the "To," block printed on every bill of a project, then reloads the project. */
export function useSaveBillTo(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (billTo: string) => api.saveBillTo(projectId, billTo),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["billing-project-detail", projectId] });
      toast.success("Name and address saved for all bills of this project");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the name and address")
  });
}
