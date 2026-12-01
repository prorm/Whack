export type Role = 'learner' | 'employer' | 'mentor' | 'admin'

export interface Session {
  userId: string
  displayName: string
  role: Role
  orgIds: string[]
  scopes: string[]
  demo: boolean
  csrfToken: string
}

export type Validation = 'validated' | 'awaiting_validation' | 'supervised'

export interface CapabilityDTO {
  id: string
  title: string
  description: string
  prerequisiteIds: string[]
  proofKind: string
  registryVersion: number
  validation: Validation
  sfiaCode?: string
  sfiaLevel?: number
}

export interface AssessmentMetaDTO {
  id: string
  version: number
  blueprintId: string
  kind: string
  tests: { capabilityId: string; required: boolean }[]
  status: 'draft' | 'approved' | 'retired'
  publicRubric: string[]
  difficulty: 'easy' | 'medium' | 'hard'
  estimatedMinutes: number
}

export interface RequirementDTO {
  id: string
  quote: string
  span: { start: number; end: number }
  capabilityId: string | null
  priority: 'must' | 'nice'
  level: 'awareness' | 'working' | 'proficient'
  status: 'mapped' | 'awaiting_validation'
  prerequisiteIds: string[]
  reason?: string
}

export interface RoleDTO {
  id: string
  orgId: string
  title: string
  companyName: string
  version: number
  status: 'draft' | 'confirmed' | 'published' | 'archived'
  requirements: RequirementDTO[]
  capabilityIds: string[]
  sharedFoundationIds: string[]
  branchIds: string[]
  awaitingValidation: { label: string; reason: string }[]
  workProfile: {
    tickets: string[]
    stack: string[]
    workflows: string[]
    aiPolicy: string[]
    invariants: string[]
    rubric: string[]
  }
  courseId: string | null
  demo: boolean
}

export interface RoleDiffDTO {
  roleId: string
  fromVersion: number
  toVersion: number
  addedIds: string[]
  removedIds: string[]
  changedIds: string[]
  unchangedIds: string[]
  affectedUnitIds: string[]
  awaitingValidation: string[]
}

export interface CourseDTO {
  id: string
  roleId: string
  version: number
  title: string
  status: 'draft' | 'published' | 'stale' | 'archived'
  modules: ModuleDTO[]
  demo: boolean
  provenance?: string
  estimatedMinutes?: number
  assignment?: { id: string; title: string; fields: { id: string; label: string; max: number }[]; rubric: string[] }
  aiPlan?: {
    summary: string
    foundationalConcepts: string[]
    modules: { title: string; purpose: string; unitIds: string[] }[]
    misconceptionPriorities?: { unitId: string; focus: string }[]
    rationale?: string
    provenance?: ReviewedAiProvenance
  }
}

export interface ModuleDTO {
  id: string
  title: string
  level: 'foundations' | 'core' | 'applied' | 'capstone'
  prerequisiteIds: string[]
  units: UnitDTO[]
}

export interface UnitDTO {
  id: string
  title: string
  objectives: string[]
  effortMinutes: number
  capabilityIds: string[]
  prerequisiteIds: string[]
  misconceptionIds: string[]
  resources: ResourceDTO[]
  checkpointId: string | null
  assessmentBlueprintIds: string[]
  practiceRoute: string | null
  validation: Validation
  misconceptions?: string[]
  applicationTask?: string
  lesson?: UnitLessonDTO
  reviewedAi?: {
    outline?: ReviewedAiProvenance
    checkpoint?: ReviewedAiProvenance
    motion?: ReviewedMotionArtifact[]
  }
}

export interface UnitLessonDTO {
  workplaceContext?: string
  explanation?: string
  workedExample?: string
  misconceptions?: { id: string; text: string; correction: string | null }[]
  predictionQuestions?: { prompt: string; choices: string[]; answerIndex: number; explanation: string; misconceptionId: string | null }[]
  successCriteria?: string[]
  resourceSearchConcepts?: string[]
}

export interface ReviewedAiProvenance {
  stage: 'A2' | 'A8' | 'A9' | 'A9_AUTHORED'
  mode: string
  generatedAt?: string
  model?: string | null
  promptVersion?: string | null
  artifactHash: string
  latencyMs?: number
  reservedMicrodollars?: number
  approval: 'human_approved'
}

export interface ReviewedMotionArtifact {
  spec: unknown
  provenance: ReviewedAiProvenance
  contentHash: string
}

export interface ResourceDTO {
  id: string
  lane: 'watch' | 'read' | 'explain' | 'practice'
  source: string
  title: string
  creatorName: string
  creatorUrl: string
  canonicalUrl: string
  language: string
  minutes: number
  licence: string | null
  status: 'published' | 'unavailable'
  notes?: { summary: string; takeaways: string[]; lookFor: string[]; pitfall: string }
  media?: { kind: 'youtube' | 'mp4' | 'interactive' | 'storyboard' | 'topic-clip'; url?: string; videoId?: string; captionsUrl?: string; transcript?: string
    posterUrl?: string; lessonId?: string; specHash?: string; interactiveRoute?: string; narration?: string
    sourceTitle?: string; startMs?: number; endMs?: number; sourceDurationMs?: number; hasCaptions?: boolean; objectiveId?: string }
  provenance: string
}

export interface EvidenceSummaryDTO {
  learnerId: string
  provenCapabilityIds: string[]
  receipts: ReceiptDTO[]
  reviewPending: number
  asOf: string
}

export interface ReceiptDTO {
  id: string
  trialId: string
  assessmentId: string
  assessmentVersion: number
  capabilityIds: string[]
  passed: boolean
  level: 'system_assessed' | 'reviewer_verified'
  issuedAt: string
  signature: string
  keyId: string
  digest: string
  reviewStatus: 'none' | 'pending' | 'approved' | 'changes_requested'
  publicShareUrl?: string
}

export interface CandidateDTO {
  learnerId: string
  displayName: string
  sharedCapabilityIds: string[]
  coveredCapabilityIds: string[]
  missingCapabilityIds: string[]
  receiptIds: string[]
  readiness: 'partial' | 'simulation_complete'
  demo: boolean
}

export interface GateDTO {
  id: string
  kind: 'G1' | 'G2' | 'G3' | 'G4' | 'G5'
  subjectId: string
  version: number
  title: string
  status: 'pending' | 'approved' | 'changes_requested' | 'rejected'
  createdAt: string
  summary: string
  reviewPayload: unknown
  roleVersion?: number
}

export type Api = <T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }) => Promise<T>
export interface FeatureProps {
  session: Session
  api: Api
  navigate: (hash: string) => void
  routeParams?: Record<string, string>
}
