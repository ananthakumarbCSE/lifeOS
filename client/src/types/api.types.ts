export interface ApiResponse<T> {
  data: T;
  error?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface BrainDumpObjective {
  title: string;
  description: string;
  category: string;
  priority: string;
  estimatedHours: number;
  deadline: string;
  suggestedTasks: Array<{
    title: string;
    estimatedHours: number;
    order: number;
  }>;
}

export interface BrainDumpResponse {
  analysisId: string;
  objectives: BrainDumpObjective[];
}

export interface EisenhowerClassification {
  goalId: string;
  quadrant: string;
  reasoning: string;
}

export interface EisenhowerResponse {
  analysisId: string;
  classifications: EisenhowerClassification[];
}

export interface ConflictData {
  _id: string;
  type: string;
  severity: 'warning' | 'critical';
  description: string;
  involvedNodeIds: string[];
  suggestion: string;
  resolved: boolean;
}

export interface WeeklySession {
  goalId: string;
  goalTitle: string;
  taskTitle: string;
  durationHours: number;
  timeSlot: 'morning' | 'afternoon' | 'evening';
}

export interface WeeklyDay {
  dayName: string;
  date: string;
  sessions: WeeklySession[];
  totalHours: number;
}

export interface WeeklyPlanResponse {
  analysisId: string;
  weekStart: string;
  days: WeeklyDay[];
  totalWeekHours: number;
  notes: string;
}

export interface ProgressData {
  goals: {
    total: number;
    planned: number;
    active: number;
    completed: number;
    blocked: number;
    averageCompletion: number;
  };
  tasks: {
    total: number;
    completed: number;
    completionRate: number;
  };
  projects: {
    total: number;
    active: number;
    completed: number;
  };
  categoryBreakdown: Record<string, { total: number; completed: number }>;
  recentActivity: Array<{
    action: string;
    entityType: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

export interface YouTubeExtractionResponse {
  analysisId: string;
  videoId?: string;
  canonicalUrl?: string;
  videoTitle: string;
  summary: string;
  aiProvider?: 'gemini' | 'groq';
  aiModel?: string;
  transcriptLanguage?: string;
  steps: Array<{
    order: number;
    title: string;
    description: string;
    estimatedHours: number;
  }>;
}

export type AgentActionType =
  | 'create_goal'
  | 'create_project'
  | 'create_task'
  | 'update_goal'
  | 'update_project'
  | 'update_task'
  | 'connect_task_to_goal'
  | 'connect_task_to_project'
  | 'create_task_dependency'
  | 'update_task_relationship';

export interface AgentAction {
  type: AgentActionType;
  refId?: string;
  goalId?: string;
  projectId?: string;
  taskId?: string;
  sourceTaskId?: string;
  targetTaskId?: string;
  connectionId?: string;
  relationshipType?: 'depends-on' | 'blocks' | 'related-to' | 'part-of';
  title?: string;
  description?: string;
  category?: string;
  status?: 'planned' | 'active' | 'completed' | 'blocked';
  priority?: 'critical' | 'high' | 'medium' | 'low';
  estimatedHours?: number;
  deadline?: string;
  reason: string;
}

export interface AgentPlanResponse {
  analysisId: string;
  summary: string;
  actions: AgentAction[];
}
