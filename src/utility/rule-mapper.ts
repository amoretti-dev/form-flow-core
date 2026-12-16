import jsonLogic, { type RulesLogic } from "json-logic-js";
import type { FieldControlType } from "../models/field-definition";
import type { FieldRuleGroupDefinition } from "../models/group";
import type { FieldRuleDefinition } from "../models/rule";
import { RuleHelper } from "./rule-helper";
import {
  isDynamicValueRef,
  isEmpty,
  isFiniteNumber,
  isoDateTime,
  isScalar,
  readFieldValue,
} from "./rule-values";

type EngineExpression = boolean |
  { and: EngineExpression[] } |
  { or: EngineExpression[] } |
  { "!": EngineExpression };

const ordering = {
  lt: "<",
  lte: "<=",
  gt: ">",
  gte: ">=",
  dateBefore: "<",
  dateAfter: ">",
} as const;

const isList = (value: unknown): value is (string | number | boolean)[] =>
  Array.isArray(value) && value.every(isScalar);

function matchesType(value: unknown, type?: FieldControlType): boolean {
  switch (type) {
    case "date": return isoDateTime(value) !== undefined;
    case "text": return typeof value === "string";
    case "number":
    case "slider": return isFiniteNumber(value);
    case "checkbox":
    case "switch": return typeof value === "boolean";
    case "multipleSelect": return isList(value);
    default: return isScalar(value) || (!type && isList(value));
  }
}

function sameValue(left: unknown, right: unknown) {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && Array.from(left).every((item, index) => item === right[index]);
  }
  return left === right;
}

function conditionMatches(
  rule: FieldRuleDefinition,
  values: Record<string, unknown>,
  types: ReadonlyMap<string, FieldControlType>,
): boolean {
  const source = readFieldValue(values, rule.conditionFieldId);
  const { operator } = rule;
  if (operator === "isEmpty" || operator === "isNotEmpty") {
    return isEmpty(source) === ((operator === "isEmpty") !== !!rule.not);
  }
  const fieldType = types.get(rule.conditionFieldId);
  if (!matchesType(source, fieldType)) return false;

  const reference = isDynamicValueRef(rule.value) ? rule.value.var : operator === "var" ? rule.value : undefined;
  const value: unknown = reference === undefined ? rule.value : readFieldValue(values, reference);
  if (reference !== undefined && value == null) return false;

  let match: boolean;
  switch (operator) {
    case "eq":
    case "var":
    case "neq":
      if (!(isScalar(value) || isList(value))) return false;
      if (fieldType === "date" && isoDateTime(value) === undefined) return false;
      match = sameValue(source, value) === (operator !== "neq");
      break;
    case "lt":
    case "lte":
    case "gt":
    case "gte":
    case "dateBefore":
    case "dateAfter": {
      const compareDate = fieldType === "date" || operator === "dateBefore" ||
        operator === "dateAfter" || (!fieldType && typeof source === "string");
      const left = compareDate ? isoDateTime(source) : source;
      const right = compareDate ? isoDateTime(value) : value;
      if (!isFiniteNumber(left) || !isFiniteNumber(right)) return false;
      match = jsonLogic.apply({ [ordering[operator]]: [left, right] } as RulesLogic) === true;
      break;
    }
    case "in":
      if (!isList(value) || (fieldType === "date" && value.some((date) => isoDateTime(date) === undefined))) return false;
      match = Array.isArray(source) ? source.some((item) => value.includes(item)) : isScalar(source) && value.includes(source);
      break;
    case "contains":
      if (Array.isArray(source) && isScalar(value)) match = source.includes(value);
      else if (typeof source === "string" && typeof value === "string") match = source.includes(value);
      else return false;
      break;
    case "startsWith":
    case "endsWith":
      if (typeof source !== "string" || typeof value !== "string") return false;
      match = operator === "startsWith" ? source.startsWith(value) : source.endsWith(value);
      break;
    case "lengthEquals":
      if (typeof source !== "string" || !isFiniteNumber(value)) return false;
      match = source.length === value;
      break;
    case "isTrue":
    case "isFalse":
    case "truthy":
      if (typeof source !== "boolean") return false;
      match = source === (operator !== "isFalse");
      break;
  }
  return match !== !!rule.not;
}

export class RuleMapper {
  static mapGroupToEngine(
    group: FieldRuleGroupDefinition,
    values: Record<string, unknown>,
    types: ReadonlyMap<string, FieldControlType>,
  ): EngineExpression {
    const args = group.rules.map((rule) =>
      RuleHelper.isGroup(rule) ? this.mapGroupToEngine(rule, values, types) : conditionMatches(rule, values, types),
    );
    const expression = group.operator === "and" ? { and: args } : { or: args };
    return group.not ? { "!": expression } : expression;
  }
}
