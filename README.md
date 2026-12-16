# FormFlow Core

FormFlow evaluates whether form fields are visible, required, disabled or readonly. Rules are data you can store as JSON. Your application still owns rendering, submitted values and validation with tools such as React Hook Form, TanStack Form or Zod.

This guide describes `@form-flow/core@3.0.0-beta.0`. See the [migration guide](MIGRATION.md) when upgrading from `2.0.4`. The package supports ESM and CommonJS on Node 22.12 or later and works with Vite. Builder ID generation uses Web Crypto.

## Quick start

Use the installed beta in a TypeScript or Vite project. Define a conditional field and two source-only fields. A user can see the approval note if their account tier matches the required tier.

<!-- quick-start -->
```ts
import {
  FormFlowRuleEvaluator,
  validateFormFlowDefinition,
  type FormFlowDefinition,
} from "@form-flow/core";

const definition = {
  formId: "approval",
  ruleContextFields: [
    { id: "account.tier", label: "Account tier", type: "singleSelect" },
    { id: "requiredTier", label: "Required tier", type: "singleSelect" },
  ],
  fields: [{
    id: "approvalNote",
    label: "Approval note",
    type: "text",
    visibleIf: {
      groupId: "approval-visibility",
      ruleType: "visibleIf",
      operator: "and",
      rules: [{
        ruleId: "same-tier",
        conditionFieldId: "account.tier",
        operator: "eq",
        value: { var: "requiredTier" },
      }],
    },
  }],
} satisfies FormFlowDefinition;

const saved = JSON.stringify(definition);
const loaded: unknown = JSON.parse(saved);
const validated = validateFormFlowDefinition(loaded);
if (!validated.valid) throw new Error(JSON.stringify(validated.diagnostics));

const state = FormFlowRuleEvaluator.evaluateDefinition(validated.definition, {
  account: { tier: "pro" },
  requiredTier: "pro",
});
console.log(state.approvalNote);
// { visible: true, required: false, disabled: false, readonly: false }
```
<!-- /quick-start -->

The same rule yields `visible: false` for `account.tier: "free"` or when either input is absent. A field without rules starts visible and optional, with disabled and readonly both false. Each property is independent. Decide in the host how a hidden or disabled field affects submission and value validation.

## Validate definitions when loading and saving

Call `validateFormFlowDefinition(input)` before accepting a new rule document. It either returns the typed `definition` or diagnostic entries with a `code`, JSON `path` and `message`. Keep the last valid definition while the user resolves diagnostics in a draft. An empty group is an incomplete draft.

`FormFlowRuleEvaluator.evaluateDefinition` also validates the full document and throws `FormFlowSchemaError` with the diagnostics before returning any states. Its default budget is 32 group levels and 1,000 rule nodes per form. Validation and full evaluation accept `maxDepth` up to 128 and `maxNodes` up to 100,000. Pass the same limits to the dependency graph if you use it for incremental evaluation.

Declare all input IDs in `fields` or `ruleContextFields`. Dotted keys address nested values. An exact flat key takes precedence when both representations exist. Only own properties are read. The field-only evaluator overloads validate rule structure and known types and allow undeclared inputs supplied by the host. Use the full definition API when accepting serialized rules.

## Operator matrix

| Operators | Source controls and operands | Result when the source is missing or null |
| --- | --- | --- |
| `eq`, `neq` | All controls. Strict equality for scalars. Multiple-select equality checks array order and strict element equality. A reference such as `{ var: "account.tier" }` supplies the second operand. | False |
| `lt`, `lte`, `gt`, `gte` | Number, slider or date. Both numbers must be finite. Dates compare by time. | False |
| `dateBefore`, `dateAfter` | Date. Calendar `YYYY-MM-DD` or ISO timestamp with seconds and explicit timezone. Calendar dates represent UTC midnight. Invalid dates and `Date` objects are rejected as operands. | False |
| `in` | Any control and a non-empty list of scalar candidates. Scalar sources use strict membership. Multiple-select sources match when at least one selected value is in the list. | False |
| `contains` | Text with a string operand checks a case-sensitive substring. Multiple-select with a scalar operand checks strict membership. | False |
| `startsWith`, `endsWith`, `lengthEquals` | Text. String prefixes and suffixes are case-sensitive. Length takes a non-negative integer. | False |
| `isTrue`, `isFalse`, `truthy` | Checkbox and switch. These operators take no operand. | False |
| `isEmpty`, `isNotEmpty` | All controls. Missing, null, empty string and empty array are empty. Zero, false and whitespace-only strings are present. | True / false |

Scalar values are strings, finite numbers or booleans. A missing comparison operand makes the leaf false even when the leaf is negated. A negated group inverts the aggregate result. The legacy `var` operator accepts a field path and now uses the same strict equality as `eq`. Prefer the second-operand object in new definitions.

## API

- `validateFormFlowDefinition` and `FormFlowSchemaError` are the validation boundary.
- `FormFlowRuleEvaluator.evaluateDefinition`, `evaluateField` and `evaluateFields` compute states from the current input snapshot. `FormFlowDependencyGraph` indexes both operands. Its `getSourceFieldIds` is useful when comparing old and new snapshots. `evaluateDependentFields` coalesces several changed paths into one evaluation per affected target.
- `createRuleBuilderHelpers` and `createFieldRuleWorkspaceHelpers` maintain authoring state without freezing caller objects. Shared unchanged data stays shared. Use immutable updates.
- `createOperatorRegistry` provides per-instance picker metadata. The previous global registry remains as a deprecated compatibility export. Picker metadata cannot change evaluation rules.
- Field dependencies can form cycles. Graph traversal terminates and evaluation reads the same input snapshot throughout. A circular reference within a rule tree itself is invalid.

Run `npm run verify:package` to test a clean install, typecheck, build, tarball, both Node module formats and the quick start in a Vite consumer.

[Changelog](CHANGELOG.md) · [Migration from 2.0.4](MIGRATION.md) · [MIT License](LICENSE)
