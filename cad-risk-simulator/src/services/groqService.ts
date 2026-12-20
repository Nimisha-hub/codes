/**
 * Explanation texts (Groq removed)
 * ================================
 * The app used to ask a Groq-hosted language model (via /api/groq/explain) to reword two
 * texts on the old patient report page. The Groq endpoint and API key are removed: no
 * report data leaves the browser. These functions now return the built-in clinical text
 * straight away, with source 'fallback', so callers keep working unchanged.
 */

export type ExplanationSource = 'provider' | 'mock' | 'fallback';

export interface ExplanationResponse<T> {
  success: boolean;
  source: ExplanationSource;
  data: T;
  model?: string;
  error?: string;
}

export interface ScoreExplanationInput {
  riskScore: number;
  riskBand: string;
  topContributors: string[];
}

export interface ParameterExplanationInput {
  parameters: Array<{
    parameter: string;
    impact: string;
    value: string | number;
    units?: string;
  }>;
}

export async function fetchScoreMeaningExplanation(
  _input: ScoreExplanationInput,
  fallbackText: string
): Promise<ExplanationResponse<string>> {
  return { success: false, source: 'fallback', data: fallbackText, error: 'AI explanations are switched off' };
}

export async function fetchParameterExplanations(
  _input: ParameterExplanationInput,
  fallbackMap: Record<string, string>
): Promise<ExplanationResponse<Record<string, string>>> {
  return { success: false, source: 'fallback', data: fallbackMap, error: 'AI explanations are switched off' };
}
