import { conditionalFieldPropertiesArray, type FieldDefinition, type RuleContextFieldDefinition } from "./models/field-definition";
import type { FormFlowDefinition } from "./models/form-definition";
import type { FieldRuleNode } from "./models/group";
import { RuleHelper } from "./utility/rule-helper";
import { isDynamicValueRef } from "./utility/rule-values";
import { FormFlowSchemaError, inspectDefinition, type FormFlowValidationLimits } from "./utility/schema-validator";

export class DependencyGraph {
  private readonly dependentsMap = new Map<string, Set<string>>();
  readonly strict: boolean;
  readonly contextFields: RuleContextFieldDefinition[];
  readonly limits?: FormFlowValidationLimits;

  constructor(definition: FormFlowDefinition, limits?: FormFlowValidationLimits);
  constructor(fields: FieldDefinition[], ruleContextFields?: RuleContextFieldDefinition[]);
  constructor(
    definitionOrFields: FormFlowDefinition | FieldDefinition[],
    contextOrLimits?: RuleContextFieldDefinition[] | FormFlowValidationLimits,
  ) {
    const definition = Array.isArray(definitionOrFields)
      ? {
          formId: "fields",
          fields: definitionOrFields,
          ruleContextFields: Array.isArray(contextOrLimits) ? contextOrLimits : [],
        }
      : definitionOrFields;

    this.strict = !Array.isArray(definitionOrFields);
    this.limits = contextOrLimits && !Array.isArray(contextOrLimits) ? { ...contextOrLimits } : undefined;
    const { diagnostics } = inspectDefinition(definition, this.limits, this.strict);
    if (diagnostics.length) throw new FormFlowSchemaError(diagnostics);

    this.contextFields = (definition.ruleContextFields ?? []).map(({ id, type, label }) => ({ id, type, label }));

    for (const field of definition.fields) {
      const dependencies = new Set<string>();
      for (const property of conditionalFieldPropertiesArray) {
        const rule = field[property];
        if (rule) this.extractDependencies(rule, dependencies);
      }
      for (const source of dependencies) {
        const targets = this.dependentsMap.get(source) ?? new Set<string>();
        targets.add(field.id);
        this.dependentsMap.set(source, targets);
      }
    }
  }

  private extractDependencies(node: FieldRuleNode, dependencies: Set<string>) {
    if (RuleHelper.isGroup(node)) {
      for (const child of node.rules) this.extractDependencies(child, dependencies);
      return;
    }

    dependencies.add(node.conditionFieldId);
    if (isDynamicValueRef(node.value)) dependencies.add(node.value.var);
    if (node.operator === "var" && typeof node.value === "string") dependencies.add(node.value);
  }

  getSourceFieldIds(): string[] {
    return [...this.dependentsMap.keys()];
  }

  getDependentFields(fieldId: string): Set<string> {
    const visited = new Set<string>();
    const stack = this.getSourceFieldIds().filter((id) =>
      id === fieldId || id.startsWith(`${fieldId}.`) || fieldId.startsWith(`${id}.`),
    );

    while (stack.length) {
      const current = stack.pop()!;
      for (const dependent of this.dependentsMap.get(current) ?? []) {
        if (visited.has(dependent)) continue;
        visited.add(dependent);
        stack.push(dependent);
      }
    }
    return visited;
  }
}
