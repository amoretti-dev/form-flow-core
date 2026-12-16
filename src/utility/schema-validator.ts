import {
  conditionalFieldPropertiesArray,
  type FieldControlType,
  type ConditionalFieldProperty,
} from "../models/field-definition";
import type { FormFlowDefinition } from "../models/form-definition";
import type { RuleOperatorKey } from "../models/operators";
import { acceptsFieldType, acceptsRuleValue, getOperator } from "./rule-validator";
import { isDynamicValueRef, isFieldPath, isRecord } from "./rule-values";

export type FormFlowValidationLimits = {
  /** Root groups start at depth 1. Supported range is 1–128. */
  maxDepth?: number;
  /** Maximum count of groups and conditions across the form. */
  maxNodes?: number;
};

export type FormFlowDiagnostic = {
  code:
    | "INVALID_DEFINITION" | "INVALID_FIELD" | "DUPLICATE_FIELD_ID"
    | "INVALID_GROUP" | "INVALID_GROUP_OPERATOR" | "EMPTY_GROUP"
    | "INVALID_CONDITION" | "UNKNOWN_OPERATOR" | "UNKNOWN_FIELD"
    | "INCOMPATIBLE_OPERATOR" | "MISSING_VALUE" | "INVALID_VALUE" | "INVALID_DATE"
    | "MAX_DEPTH" | "MAX_NODES" | "CYCLIC_RULE_TREE";
  path: string;
  message: string;
};

export type FormFlowValidationResult =
  | { valid: true; definition: FormFlowDefinition; diagnostics: readonly [] }
  | { valid: false; diagnostics: readonly FormFlowDiagnostic[] };

export class FormFlowSchemaError extends Error {
  constructor(public readonly diagnostics: readonly FormFlowDiagnostic[]) {
    super(diagnostics.map(({ path, message }) => `${path}: ${message}`).join("\n"));
    this.name = "FormFlowSchemaError";
  }
}

const fieldTypes = new Set<string>([
  "text", "number", "date", "singleSelect", "multipleSelect", "checkbox", "switch", "slider", "radio",
]);

function limit(value: number | undefined, defaultValue: number, maximum: number) {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : defaultValue;
}

export function inspectDefinition(
  input: unknown,
  limits: FormFlowValidationLimits = {},
  requireDeclaredSources = true,
): { diagnostics: FormFlowDiagnostic[]; types: Map<string, FieldControlType> } {
  const diagnostics: FormFlowDiagnostic[] = [];
  const types = new Map<string, FieldControlType>();
  const add = (code: FormFlowDiagnostic["code"], path: string, message: string) =>
    diagnostics.push({ code, path, message });

  if (!isRecord(input) || !isFieldPath(input.formId) || !Array.isArray(input.fields)) {
    add("INVALID_DEFINITION", "$", "Expected a form with a formId and a fields array.");
    return { diagnostics, types };
  }

  const context = input.ruleContextFields;
  if (context !== undefined && !Array.isArray(context)) {
    add("INVALID_DEFINITION", "$.ruleContextFields", "Expected an array of context fields.");
  }

  for (const [name, fields] of [["fields", input.fields], ["ruleContextFields", context]] as const) {
    if (!Array.isArray(fields)) continue;
    fields.forEach((field: unknown, index) => {
      const path = `$.${name}[${index}]`;
      if (!isRecord(field) || !isFieldPath(field.id) ||
        typeof field.label !== "string" ||
        typeof field.type !== "string" || !fieldTypes.has(field.type)
      ) {
        add("INVALID_FIELD", path, "Expected a field ID, a label and a supported control type.");
      } else if (types.has(field.id)) {
        add("DUPLICATE_FIELD_ID", `${path}.id`, `Duplicate field ID "${field.id}".`);
      } else {
        types.set(field.id, field.type as FieldControlType);
      }
    });
  }

  const maxDepth = limit(limits.maxDepth, 32, 128);
  const maxNodes = limit(limits.maxNodes, 1_000, 100_000);
  const visiting = new WeakSet<object>();
  let nodes = 0;
  let exhausted = false;

  function checkReference(path: string, id: string) {
    if (requireDeclaredSources && !types.has(id)) {
      add("UNKNOWN_FIELD", path, `Unknown field "${id}".`);
    }
  }

  function checkCondition(node: Record<string, unknown>, path: string) {
    if (!isFieldPath(node.conditionFieldId) || typeof node.ruleId !== "string" || !node.ruleId) {
      add("INVALID_CONDITION", path, "Expected a rule ID and a source field ID.");
      return;
    }
    const meta = getOperator(node.operator);
    if (!meta) {
      add("UNKNOWN_OPERATOR", `${path}.operator`, "Unknown condition operator.");
      return;
    }

    checkReference(`${path}.conditionFieldId`, node.conditionFieldId);
    const fieldType = types.get(node.conditionFieldId);
    if (fieldType && !acceptsFieldType(meta, fieldType)) {
      add("INCOMPATIBLE_OPERATOR", `${path}.operator`, `Operator is incompatible with ${fieldType}.`);
    }
    if (meta.valueType === "none") return;

    if (node.value == null) {
      add("MISSING_VALUE", `${path}.value`, "This operator requires a value.");
    } else if (!acceptsRuleValue(node.operator as RuleOperatorKey, node.value, fieldType)) {
      const date = fieldType === "date" || node.operator === "dateBefore" || node.operator === "dateAfter";
      add(date ? "INVALID_DATE" : "INVALID_VALUE", `${path}.value`,
        date ? "Expected a valid ISO date or timestamp." : "Value is incompatible with this operator.");
    } else if (isDynamicValueRef(node.value)) {
      checkReference(`${path}.value.var`, node.value.var);
    } else if (node.operator === "var" && isFieldPath(node.value)) {
      checkReference(`${path}.value`, node.value);
    }
  }

  function checkNode(node: unknown, path: string, depth: number, group: boolean) {
    if (++nodes > maxNodes) {
      exhausted = true;
      add("MAX_NODES", path, `A form can contain at most ${maxNodes} rule nodes.`);
      return;
    }
    if (group && depth > maxDepth) {
      add("MAX_DEPTH", path, `Groups can nest at most ${maxDepth} levels.`);
      return;
    }
    if (!isRecord(node) || (node.not !== undefined && typeof node.not !== "boolean")) {
      add(group ? "INVALID_GROUP" : "INVALID_CONDITION", path, "Expected a rule object with an optional boolean not flag.");
      return;
    }
    if (!group) {
      checkCondition(node, path);
      return;
    }
    if (visiting.has(node)) {
      add("CYCLIC_RULE_TREE", path, "A group cannot contain itself.");
      return;
    }
    if (typeof node.groupId !== "string" || !node.groupId || !conditionalFieldPropertiesArray.includes(node.ruleType as ConditionalFieldProperty) || !Array.isArray(node.rules)) {
      add("INVALID_GROUP", path, "Expected a group ID, a supported ruleType and a rules array.");
      return;
    }
    if (node.operator !== "and" && node.operator !== "or") {
      add("INVALID_GROUP_OPERATOR", `${path}.operator`, 'Expected "and" or "or".');
    }
    if (node.rules.length === 0) {
      add("EMPTY_GROUP", `${path}.rules`, "Add at least one condition to the group.");
    }

    visiting.add(node);
    for (let index = 0; index < node.rules.length && !exhausted; index++) {
      const child: unknown = node.rules[index];
      checkNode(child, `${path}.rules[${index}]`, depth + 1,
        isRecord(child) && ("rules" in child || "ruleType" in child));
    }
    visiting.delete(node);
  }

  for (let index = 0; index < input.fields.length && !exhausted; index++) {
    const field: unknown = input.fields[index];
    if (!isRecord(field)) continue;
    for (const ruleType of conditionalFieldPropertiesArray) {
      if (exhausted) break;
      if (field[ruleType] !== undefined) {
        checkNode(field[ruleType], `$.fields[${index}].${ruleType}`, 1, true);
      }
    }
  }

  return { diagnostics, types };
}

export function validateFormFlowDefinition(
  input: unknown,
  limits?: FormFlowValidationLimits,
): FormFlowValidationResult {
  const { diagnostics } = inspectDefinition(input, limits);
  return diagnostics.length
    ? { valid: false, diagnostics }
    : { valid: true, definition: input as FormFlowDefinition, diagnostics: [] };
}
