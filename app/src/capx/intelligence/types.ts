export type PrincipalRole = 'learner' | 'employer' | 'mentor' | 'admin';

export interface Session {
  userId: string;
  displayName: string;
  role: PrincipalRole;
  orgIds: string[];
  scopes: string[];
  demo: boolean;
  csrfToken: string;
}

export type Api = <T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }) => Promise<T>;

export interface IntelligenceProps {
  session: Session;
  api: Api;
  navigate: (hash: string) => void;
  routeParams?: Record<string, string>;
}

export interface Capability {
  id: string;
  title: string;
  description: string;
  prerequisiteIds: string[];
  proofKind: string;
  registryVersion: number;
  validation: 'validated' | 'awaiting_validation' | 'supervised';
}

export interface Requirement {
  id: string;
  quote: string;
  span: { start: number; end: number };
  capabilityId: string | null;
  priority: 'must' | 'nice';
  level: 'awareness' | 'working' | 'proficient';
  status: 'mapped' | 'awaiting_validation';
  prerequisiteIds: string[];
  reason?: string;
  alias?: string;
  provenance?: string;
  candidateAliases?: { label: string; capabilityId: string; provenance: string }[];
}

export interface WorkProfile {
  tickets: string[];
  stack: string[];
  workflows: string[];
  aiPolicy: string[];
  invariants: string[];
  rubric: string[];
  scarNotes?: string[];
}

export interface Redaction {
  category: string;
  span?: { start: number; end: number };
  start?: number;
  end?: number;
}

export interface Role {
  id: string;
  orgId: string;
  title: string;
  companyName: string;
  version: number;
  status: 'draft' | 'confirmed' | 'published' | 'archived';
  requirements: Requirement[];
  capabilityIds: string[];
  sharedFoundationIds: string[];
  branchIds: string[];
  awaitingValidation: { label: string; reason: string }[];
  workProfile: WorkProfile;
  courseId: string | null;
  demo: boolean;
  sanitizedSource?: string;
  source?: string;
  sourceText?: string;
  jobDescription?: string;
  redactions?: Redaction[];
  graph?: {
    nodes?: GraphNode[];
    edges?: { from: string; to: string; reason?: string }[];
    orderedIds?: string[];
  };
  tasks?: { id: string; quote: string; span: { start: number; end: number }; requirementIds: string[] }[];
  diagnostics?: unknown;
  latencyMs?: number;
  diff?: RoleDiff;
}

export interface GraphNode {
  id: string;
  title: string;
  kind: 'explicit' | 'inferred' | 'awaiting';
  validation: Capability['validation'];
  reason?: string;
  requirementIds: string[];
}

export interface RoleDiff {
  roleId: string;
  fromVersion: number;
  toVersion: number;
  addedIds: string[];
  removedIds: string[];
  changedIds: string[];
  unchangedIds: string[];
  affectedUnitIds: string[];
  awaitingValidation: string[];
  effortMinutes?: number;
  practiceRoute?: string | null;
}

export interface Assessment {
  id: string;
  version: number;
  blueprintId: string;
  kind: string;
  tests: { capabilityId: string; required: boolean }[];
  status: 'draft' | 'approved' | 'retired';
  publicRubric: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  estimatedMinutes: number;
}

export interface AssessmentPreview {
  available: { capabilityId: string; title: string; assessments: Omit<Assessment, 'tests'>[] }[];
  pending?: (string | { capabilityId?: string; id?: string; label?: string; reason?: string })[];
  practiceVariant?: { label?: string; title: string; visibleOutcome: string; invariantOutcome: string; practiceRoute?: string } | null;
  invariants?: string[];
  humanRubric?: string[];
}

export interface RoleComparisonData {
  sharedFoundationIds: string[];
  roles: { roleId: string; sharedFoundationIds: string[]; branchIds: string[] }[];
  comparedRoles?: Role[];
  capabilities?: Capability[];
  counts?: Record<string, number>;
}

export interface Candidate {
  learnerId: string;
  displayName: string;
  sharedCapabilityIds: string[];
  coveredCapabilityIds: string[];
  missingCapabilityIds: string[];
  receiptIds: string[];
  readiness: 'partial' | 'simulation_complete';
  demo: boolean;
  artifacts?: { label: string; url: string }[];
}

export interface Gate {
  id: string;
  kind: 'G1' | 'G2' | 'G3' | 'G4' | 'G5';
  subjectId: string;
  version: number;
  title: string;
  status: 'pending' | 'approved' | 'changes_requested' | 'rejected';
  createdAt: string;
  summary: string;
  reviewPayload: unknown;
}

export type Page<T> = { items: T[]; nextCursor: string | null } | T[];

export function itemsOf<T>(page: Page<T> | undefined): T[] {
  return Array.isArray(page) ? page : page?.items ?? [];
}
