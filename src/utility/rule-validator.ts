import type { FieldControlType } from "../models/field-definition";
import {
  FORM_FLOW_OPERATORS_MAP,
  type RuleOperatorKey,
  type RuleOperatorMeta,
} from "../models/operators";
import type { FieldRuleDefinition } from "../models/rule";
import {
  hasOwn,
  isDynamicValueRef,
  isFieldPath,
  isFiniteNumber,
  isoDateTime,
  isScalar,
} from "./rule-values";

export type RuleBuilderValidationResult = {
  isComplete: boolean;
  requiresValue: boolean;
};

export function getOperator(operator: unknown): RuleOperatorMeta | undefined {
  return typeof operator === "string" && hasOwn(FORM_FLOW_OPERATORS_MAP, operator)
    ? FORM_FLOW_OPERATORS_MAP[operator as RuleOperatorKey]
    : undefined;
}

export function acceptsFieldType(operator: RuleOperatorMeta, fieldType: FieldControlType) {
  return operator.allowedTypes === "all" || !!operator.allowedTypes?.includes(fieldType);
}

export function acceptsRuleValue(
  operator: RuleOperatorKey,
  value: unknown,
  fieldType?: FieldControlType,
): boolean {
  if (operator === "var") return isFieldPath(value) || isDynamicValueRef(value);
  if (isDynamicValueRef(value)) return true;

  if (operator === "in") {
    return Array.isArray(value) && value.length > 0 && value.every((item) =>
      fieldType === "date" ? isoDateTime(item) !== undefined : isScalar(item),
    );
  }
  if (operator === "lengthEquals") return isFiniteNumber(value) && Number.isInteger(value) && value >= 0;
  if (operator === "dateAfter" || operator === "dateBefore") return isoDateTime(value) !== undefined;
  if (operator === "startsWith" || operator === "endsWith") return typeof value === "string";
  if (operator === "contains") return fieldType === "text" ? typeof value === "string" : isScalar(value);

  switch (fieldType) {
    case "number":
    case "slider":
      return isFiniteNumber(value);
    case "date":
      return isoDateTime(value) !== undefined;
    case "checkbox":
    case "switch":
      return typeof value === "boolean";
    case "text":
      return typeof value === "string";
    case "multipleSelect":
      return Array.isArray(value) && value.every(isScalar);
    default:
      return isScalar(value) || (!fieldType && Array.isArray(value) && value.every(isScalar));
  }
}

export class RuleValidator {
  static isDynamicValueRef = isDynamicValueRef;

  static requiresValue(operator: RuleOperatorKey) {
    const meta = getOperator(operator);
    return !!meta && meta.valueType !== "none";
  }

  static stringIsNotEmpty(value: unknown): boolean {
    return typeof value === "string" && value.trim().length > 0;
  }

  static numberIsValid = isFiniteNumber;

  static validate(rule: FieldRuleDefinition, fieldType: FieldControlType): RuleBuilderValidationResult {
    const operator = getOperator(rule.operator);
    if (!operator) return { isComplete: false, requiresValue: false };

    const requiresValue = this.requiresValue(rule.operator);
    return {
      isComplete: isFieldPath(rule.conditionFieldId) &&
        acceptsFieldType(operator, fieldType) &&
        (!requiresValue || acceptsRuleValue(rule.operator, rule.value, fieldType)),
      requiresValue,
    };
  }
}
