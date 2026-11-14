/**
 * Thinking level for Gemini.
 *
 * Only Gemini 3 models accept `thinkingConfig.thinkingLevel`; Gemini 2.x rejects the field, so it is
 * gated by model id rather than sent blindly. Note: APIZ's proxy accepts this field and then ignores
 * it (measured: thoughtsTokenCount stayed 994-1508 across LOW/HIGH/budget 0/8192), so the setting
 * only takes effect on Google's native endpoint. It is kept here because that is the one place the
 * knob exists, and sending it is inert elsewhere.
 */

export type ThinkingLevel = 'LOW' | 'HIGH';

export const DEFAULT_THINKING_LEVEL: ThinkingLevel = 'HIGH';

export function thinkingConfigFor(
  model: string,
  level: ThinkingLevel = DEFAULT_THINKING_LEVEL
): { thinkingLevel: ThinkingLevel } | undefined {
  const id = String(model || '')
    .toLowerCase()
    .replace(/^req\//, '')
    .replace(/^models\//, '');
  return /(^|\/)gemini-3/.test(id) ? { thinkingLevel: level } : undefined;
}