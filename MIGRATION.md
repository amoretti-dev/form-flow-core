# Migrate from 2.0.4 to v3

Start with the documented v3 prerelease once available. The v2 line remains the default npm install until the next stable release.

| v2 contract | v3 migration |
| --- | --- |
| `FormFlowRuleBuilder` class keeps builder state | Use `createRuleBuilderHelpers()` and keep its returned state in your application. For selecting and updating rules on form fields, use `createFieldRuleWorkspaceHelpers()`. |
| `CustomFieldControlType` and generic `FieldDefinition<T>` | Use the built-in `FieldControlType` union. Put properties specific to your control in `metadata` and map its UI in the host. |
| Engine expressions, `FormFlowRuleMapper`, raw `evaluate` and engine factory exports in earlier builds | Store `FieldRuleGroupDefinition` and evaluate with `FormFlowRuleEvaluator`. The package only exports its root entry point. |
| Global `FormFlowOperatorRegistry` settings | Create an independent registry per picker with `createOperatorRegistry`. Metadata can hide or label operators. The set of supported operators is part of the schema. |
| Missing inputs could make comparisons true, and legacy `var` coerced operands | Source and reference values must be present for comparisons. Use `value: { var: "field.path" }` for a strict dynamic comparison. |
| Legacy date expressions and empty groups | Use valid ISO strings and provide at least one operand per group. Validate stored definitions before enabling new rules. |
| Older Node releases and file-level imports | Use Node 22.12+ and import from `@form-flow/core`. Both ESM import and CommonJS require remain available. |

Declare each source-only input, including a dotted path, in `ruleContextFields`. At load time validate imported definitions. When the draft is invalid, keep the previous active version and show diagnostics at the referenced paths. See the [quick start and operator matrix](README.md) for the value contract.
