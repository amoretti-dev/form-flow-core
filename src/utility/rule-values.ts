export type RuleValueReference = { var: string };

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const hasOwn = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key);

export const isFieldPath = (value: unknown): value is string =>
  typeof value === "string" && value.split(".").every((part) => part.trim() !== "");

export const isDynamicValueRef = (value: unknown): value is RuleValueReference =>
  isRecord(value) &&
  Object.keys(value).length === 1 &&
  hasOwn(value, "var") &&
  isFieldPath(value.var);

export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const isScalar = (value: unknown): value is string | number | boolean =>
  typeof value === "string" || typeof value === "boolean" || isFiniteNumber(value);

export const isEmpty = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && value.length === 0);

export function readFieldValue(values: Record<string, unknown>, path: string): unknown {
  if (hasOwn(values, path)) return values[path];

  let current: unknown = values;
  for (const part of path.split(".")) {
    if (typeof current !== "object" || current === null || !hasOwn(current, part)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

// A calendar date or an ISO timestamp with an explicit timezone.
export function isoDateTime(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(value);
  if (!match) return undefined;

  const day = Date.parse(match[1]);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== match[1]) {
    return undefined;
  }

  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}
