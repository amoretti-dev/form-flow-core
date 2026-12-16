# Migrate from 2.0.4 to 3.0.0-beta.0

Once the beta is available on npm, install it with `npm install @form-flow/core@3.0.0-beta.0`. The release plan puts the beta on `next` and keeps `latest` on `2.0.4`.

| In 2.0.4 | In 3.0.0-beta.0 |
| --- | --- |
| `FormFlowRuleBuilder.group` and `.value` create raw JSON Logic expressions | Convert stored expressions to `FieldRuleGroupDefinition` trees. Use `createRuleBuilderHelpers()` to edit the tree and keep the returned state in the host. Use `createFieldRuleWorkspaceHelpers()` to select and update rules on form fields. |
| `FormFlowRuleMapper`, `FormFlowRuleEvaluator.evaluate` and `extractVarsFromRule` expose the engine format | Evaluate full definitions with `FormFlowRuleEvaluator.evaluateDefinition(definition, values)`. Use `new FormFlowDependencyGraph(definition).getSourceFieldIds()` to find inputs, including references in either operand. |
| `CustomFieldControlType` and generic field and form types | Remove the generic argument from field, form and schema types. Map custom controls to a built-in `FieldControlType` and keep UI-specific settings in `metadata`. Move `FieldDefinition.defaultValue` into the host's initial values. |
| Global `FormFlowOperatorRegistry` settings | Use `createOperatorRegistry()` per picker. Apply metadata changes with `patch()` or `register()`. Registry reads return copies. Operator metadata changes the picker only. |
| Comparisons could match missing inputs, and legacy `var` could coerce operands | Missing or null operands make comparisons false. Use `value: { var: "field.path" }` for a strict comparison. `isEmpty` matches missing values, null, empty strings and empty arrays. Zero and false count as present. |
| Legacy date expressions and empty groups | Normalize date values and operands to valid ISO date strings or timestamps with an explicit timezone. Add a condition to each group that you want to keep. Omit an unused rule property to keep the default field state. |
| Older Node releases and file-level imports | Use Node 22.12.0 or later and import from the package root `@form-flow/core`. ESM and CommonJS have their own entry points and declarations. Remove any JSON Logic peer or type dependency installed solely for Core. |

Declare both input IDs in `fields` or `ruleContextFields`. For example, declare `account.tier` in `ruleContextFields` if it supplies a value and has no field state of its own.

Run `validateFormFlowDefinition(input)` on saved definitions at load time and before activating a draft. When validation fails, keep the last valid definition and show each diagnostic at its reported path. The full evaluator also throws `FormFlowSchemaError` on an invalid definition. Use the [quick start and operator matrix](README.md) to review date, list and missing-value behavior against your saved rules.
