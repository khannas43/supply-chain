// Asset stage: the one place that knows the vocabulary.
// The registry sends codes (producing, ramp_up, development, exploration); screens show the labels. Anything else is not guessed at:
// it maps to null and the screen says "not reported".

export type Stage = 'Producing' | 'Ramp-up' | 'Development' | 'Exploration'

export interface StageDef { code: string; label: Stage; emerging: boolean }

// Order is the order shown in filters and forms. 'emerging' feeds the "at least one emerging supplier" rule.
export const STAGES: readonly StageDef[] = [
  { code: 'producing', label: 'Producing', emerging: false },
  { code: 'ramp_up', label: 'Ramp-up', emerging: true },
  { code: 'development', label: 'Development', emerging: true },
  { code: 'exploration', label: 'Exploration', emerging: true },
]

export const STAGE_LABELS: Stage[] = STAGES.map((s) => s.label)
export const EMERGING_STAGES: Stage[] = STAGES.filter((s) => s.emerging).map((s) => s.label)
export const isEmergingStage = (stage: Stage) => EMERGING_STAGES.includes(stage)

const norm = (raw: string) => raw.trim().toLowerCase().replace(/[\s_-]+/g, '_')

/** A stage as the registry or a person wrote it ("ramp_up", "Ramp-up", "ramp up") to the label used on screen; null when it is not one we know. */
export function stageFromSource(raw: string | null | undefined): Stage | null {
  if (raw == null || !raw.trim()) return null
  const k = norm(raw)
  return STAGES.find((s) => s.code === k)?.label ?? null
}

/** The code the registry uses for a label. */
export const stageCode = (stage: Stage): string => STAGES.find((s) => s.label === stage)!.code
