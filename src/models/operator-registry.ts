import { hasOwn } from "../utility/rule-values";
import type { FieldControlType } from "./field-definition";
import {
  FORM_FLOW_OPERATORS_MAP,
  type RuleOperatorKey,
  type RuleOperatorMeta,
  type RuleOperatorMetaPatch,
  type RuleOperatorPatches,
  type RuleOperatorsMap,
} from "./operators";

function copyMeta(meta: RuleOperatorMeta): RuleOperatorMeta {
  return {
    ...meta,
    ...(Array.isArray(meta.allowedTypes) && { allowedTypes: [...meta.allowedTypes] }),
    ...(meta.disallowedTypes && { disallowedTypes: [...meta.disallowedTypes] }),
  };
}

function copyMap(map: RuleOperatorsMap): RuleOperatorsMap {
  return Object.fromEntries(
    Object.entries(map).map(([key, meta]) => [key, copyMeta(meta)]),
  );
}

export function createOperatorRegistry() {
  let registry = copyMap(FORM_FLOW_OPERATORS_MAP);

  return {
    get(key: RuleOperatorKey): RuleOperatorMeta | undefined {
      const meta = hasOwn(registry, key) ? registry[key] : undefined;
      return meta && copyMeta(meta);
    },
    getAll: (): RuleOperatorsMap => copyMap(registry),
    register(overrides: RuleOperatorsMap) {
      registry = { ...registry, ...copyMap(overrides) };
    },
    reset() {
      registry = copyMap(FORM_FLOW_OPERATORS_MAP);
    },
    patch(overrides: RuleOperatorPatches) {
      const next = { ...registry };
      for (const [key, patch] of Object.entries(overrides) as [RuleOperatorKey, RuleOperatorMetaPatch][]) {
        const current = next[key];
        if (!hasOwn(next, key) || !current) {
          throw new Error(`Cannot patch unknown operator "${key}".`);
        }
        next[key] = copyMeta({ ...current, ...patch });
      }
      registry = next;
    },
    excludeFieldTypes(fieldTypes: FieldControlType[], operators: RuleOperatorKey[]) {
      const next = { ...registry };
      for (const key of operators) {
        const current = next[key];
        if (!hasOwn(next, key) || !current) continue;
        next[key] = { ...current, disallowedTypes: [...(current.disallowedTypes ?? []), ...fieldTypes] };
      }
      registry = next;
    },
  };
}

/** @deprecated Use createOperatorRegistry() for per-instance picker settings. */
export const OperatorRegistry = createOperatorRegistry();
