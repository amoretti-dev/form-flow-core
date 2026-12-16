# Changelog

## Unreleased v3 beta changes

- Added document validation with structured diagnostics, strict reference comparisons and nested dependency tracking.
- Scoped the public package to the root entry point, with strict TypeScript declarations and ESM/CommonJS entry points.
- Removed the UUID dependency and replaced the global JSON Logic operation registration.
- See the [migration guide](MIGRATION.md) for user-facing changes from 2.0.4.

## 2.0.4

The latest v2 package and the baseline for the [v3 migration](MIGRATION.md).

## Breaking Changes v2.0.0 20/03/2026

### `FieldControlType` is now generic

`FieldControlType` no longer represents only the built-in control types. It now accepts custom control types through a generic parameter.

```ts
type FieldControlType<TCustom extends string = never> =
  BuiltInFieldControlType | Exclude<TCustom, BuiltInFieldControlType>;
```

This means:

- use `BuiltInFieldControlType` when you need the built-in union only
- use `FieldControlType<"myCustomType" | "anotherType">` for built-in + custom types
- stop using `CustomFieldControlType` in new code; it is still exported only as a deprecated compatibility alias

Migration examples:

```ts
// Before
type BuiltInOnly = FieldControlType;
type AllControls = CustomFieldControlType<"rating" | "currency">;

// After
type BuiltInOnly = BuiltInFieldControlType;
type AllControls = FieldControlType<"rating" | "currency">;
```

Custom field definition example:

```ts
type AppFieldTypes = "switch" | "slider" | "radio";

const fields: FieldDefinition<AppFieldTypes>[] = [

];
```

If your code relied on `FieldControlType` being built-in only, this is a breaking change and you should migrate those usages to `BuiltInFieldControlType`.

### `FORM_FLOW_OPERATORS_MAP` is no longer publicly exported

The package root no longer exposes `FORM_FLOW_OPERATORS_MAP` as part of the public API.

Use `FormFlowOperatorRegistry` instead:

```ts
import { FormFlowOperatorRegistry } from "@form-flow/core";

const operators = FormFlowOperatorRegistry.getAll();
const eqOperator = FormFlowOperatorRegistry.get("eq");
```

If you were importing `FORM_FLOW_OPERATORS_MAP` from `@form-flow/core`, this is a breaking change and you should migrate those usages to `FormFlowOperatorRegistry`.

---

## 🆕 Patch Updates v2.x

### `v2.0.1`

- Improved type safety for `FormFlowOperatorRegistry.get()` and `FormFlowOperatorRegistry.getAll()`
- Better generic inference when working with custom field control types

### `v2.0.2`

- Added `disallowedTypes` to `RuleOperatorMeta`
- You can now keep an operator broadly available with `allowedTypes` and explicitly exclude specific control types

```ts
const operators = FormFlowOperatorRegistry.getAll<"switch">();

operators.truthy = {
  label: "Is truthy",
  allowedTypes: "all",
  disallowedTypes: ["switch"]
};
```

### `v2.0.3`

- Patch release for the `2.0.2` operator filtering improvements
- No additional public API changes compared to `v2.0.2`

### Undesignated v2 patch notes from the previous README

Based on the most recent commits after `v2.0.3`, the next `2.x` patch will also include:

- `FormFlowOperatorRegistry.patch()` to partially override existing operators without redefining the full object
- `FormFlowOperatorRegistry.excludeFieldTypes()` to exclude one or more field types from multiple operators in a single call

```ts
import { FormFlowOperatorRegistry } from "@form-flow/core";

FormFlowOperatorRegistry.patch({
  eq: { hideFromPicker: true },
  neq: { hideFromPicker: true }
});

FormFlowOperatorRegistry.excludeFieldTypes(
  ["switch"],
  ["isTrue", "isFalse", "truthy"]
);
```

---
