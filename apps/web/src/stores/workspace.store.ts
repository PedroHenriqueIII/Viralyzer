import { create } from "zustand"

type WorkspaceState = {
  organizationId: string | null
  workspaceId: string | null
  instagramAccountId: string | null
  setActiveContext: (context: {
    organizationId?: string | null
    workspaceId?: string | null
    instagramAccountId?: string | null
  }) => void
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  organizationId: null,
  workspaceId: null,
  instagramAccountId: null,
  setActiveContext: (context) => set((state) => ({ ...state, ...context })),
}))
