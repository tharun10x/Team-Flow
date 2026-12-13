import {createContext, useContext, useState, useEffect, type ReactNode} from 'react';
import api from "../api/axios";
import { useAuth } from './AuthContext';


export interface Workspace{
    id:number;
    name: string;
    description: string;
    inviteCode: string;
    ownerId: number;
    ownerName: string;
    currentUserRole: string;
    memberCount: number;
}

interface WorkspaceContextType{
    workspaces: Workspace[];
    currentWorkspace:Workspace|null;
    isLoading:boolean;
    fetchWorkspaces: () => Promise<void>;
    selectWorkspace: (id: number) => void;
}

const WorkspaceContext = createContext<WorkspaceContextType|undefined>(undefined);

export const WorkspaceProvider = ({children}:{children:ReactNode})=>{

    const { isAuthenticated, isLoading:isAuthLoading } = useAuth();
    
    // The state for our Context
    const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
    const [currentWorkspace, setCurrentWorkspace] = useState<Workspace|null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const fetchWorkspaces = async ()=>{
        try {
            setIsLoading(true);
            const response = await api.get("workspaces");
            const data = response.data.data
            setWorkspaces(data); // Remember ApiResponse format!

            const saveId = localStorage.getItem("currentWorkspaceId");
            // Clears the selection if the saved workspace was deleted or left
            const found = data.find((w:Workspace)=>w.id ===Number(saveId));
            setCurrentWorkspace(found ?? null);


        } catch (error) {
            console.error("Failed to fetch workspaces", error);
        } finally {
            setIsLoading(false);
        }
    }

    const selectWorkspace = (id: number) => {
        const found = workspaces.find(w => w.id === id);
        if (found){
            setCurrentWorkspace(found);
            localStorage.setItem("currentWorkspaceId", String(id));
        }
    }
    
    useEffect(()=>{
        if (isAuthLoading) return;
        // Only fetch if the user is actually logged in
        if (isAuthenticated) {
            fetchWorkspaces();
        } else {
            // Clear out if they log out
            setWorkspaces([]);
            setCurrentWorkspace(null);
            localStorage.removeItem("currentWorkspaceId");
        }
    }, [isAuthenticated, isAuthLoading])

    // Provide the values to all children components
    return (
        <WorkspaceContext.Provider value={{ workspaces, currentWorkspace, isLoading, fetchWorkspaces, selectWorkspace }}>
            {children}
        </WorkspaceContext.Provider>
    );
}

export const useWorkspace = () =>{ 
    const context = useContext(WorkspaceContext);
    if (context === undefined) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;   

}