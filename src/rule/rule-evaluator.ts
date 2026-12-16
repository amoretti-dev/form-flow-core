import jsonLogic from "json-logic-js";
import type { DependencyGraph } from "../dependency-graph";
import type { FieldControlState, FieldControlType, FieldDefinition, FormControlState } from "../models/field-definition";
import type { FormFlowDefinition } from "../models/form-definition";
import { RuleMapper } from "../utility/rule-mapper";
import { FormFlowSchemaError, inspectDefinition, type FormFlowValidationLimits } from "../utility/schema-validator";

function evaluateField(
  field: FieldDefinition,
  values: Record<string, unknown>,
  types: ReadonlyMap<string, FieldControlType>,
): FieldControlState {
  const evaluate = (rule: FieldDefinition["visibleIf"], fallback: boolean) =>
    rule === undefined ? fallback : jsonLogic.apply(RuleMapper.mapGroupToEngine(rule, values, types)) === true;

  return {
    visible: evaluate(field.visibleIf, true),
    required: evaluate(field.requiredIf, false),
    disabled: evaluate(field.disabledIf, false),
    readonly: evaluate(field.readonlyIf, false),
  };
}

function checkedTypes(definition: FormFlowDefinition, limits?: FormFlowValidationLimits, strict = true) {
  const { diagnostics, types } = inspectDefinition(definition, limits, strict);
  if (diagnostics.length) throw new FormFlowSchemaError(diagnostics);
  return types;
}

export class RuleEvaluator {
  static evaluateDefinition(
    definition: FormFlowDefinition,
    values: Record<string, unknown>,
    limits?: FormFlowValidationLimits,
  ): FormControlState {
    const types = checkedTypes(definition, limits);
    return Object.fromEntries(definition.fields.map((field) => [field.id, evaluateField(field, values, types)]));
  }

  static evaluateField(field: FieldDefinition, values: Record<string, unknown>): FieldControlState {
    const types = checkedTypes({ formId: "fields", fields: [field] }, undefined, false);
    return evaluateField(field, values, types);
  }

  static evaluateFields(fields: FieldDefinition[], values: Record<string, unknown>): FormControlState {
    const types = checkedTypes({ formId: "fields", fields }, undefined, false);
    return Object.fromEntries(fields.map((field) => [field.id, evaluateField(field, values, types)]));
  }

  static evaluateDependentsFields(
    sourceFieldId: string,
    otherFields: FieldDefinition[],
    values: Record<string, unknown>,
    dependencyGraph: DependencyGraph,
  ): FormControlState {
    return this.evaluateDependentFields([sourceFieldId], otherFields, values, dependencyGraph);
  }

  static evaluateDependentFields(
    sourceFieldIds: Iterable<string>,
    fields: FieldDefinition[],
    values: Record<string, unknown>,
    graph: DependencyGraph,
  ): FormControlState {
    const types = checkedTypes({ formId: "fields", fields, ruleContextFields: graph.contextFields }, graph.limits, graph.strict);
    const affected = new Set<string>();
    for (const source of sourceFieldIds) {
      for (const target of graph.getDependentFields(source)) affected.add(target);
    }
    return Object.fromEntries(fields.filter((field) => affected.has(field.id))
      .map((field) => [field.id, evaluateField(field, values, types)]));
  }
}
