import type { Status } from '../types'

/** What is read of a model step's result: why the model stopped, and whether anything came back. */
type StepResult = { stopReason?: unknown; answer?: string; toolUses?: readonly unknown[] }

/**
 * How a model request ended, for its row.
 *
 * A request that failed is no exception: the engine gives it back as a result with no stop reason and nothing in it. One
 * the person interrupted looks the same, and is no fault of the model's: `wasCut`, the abort signal of the dispatch,
 * tells the two apart. A step another mod answered itself has no stop reason either, but it has an answer.
 */
export function stepStatus(result: StepResult | undefined, wasCut: boolean): Status {
  if (result?.stopReason === 'refusal') return 'block'
  const isEmpty = !result?.answer && !result?.toolUses?.length
  return result?.stopReason === null && isEmpty && !wasCut ? 'err' : 'ok'
}
