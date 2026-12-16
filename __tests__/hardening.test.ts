import jsonLogic from "json-logic-js";
import {
  createFieldRuleWorkspaceHelpers,
  createOperatorRegistry,
  createRuleBuilderHelpers,
  FormFlowDependencyGraph,
  FormFlowOperatorRegistry,
  FormFlowPrimitives,
  FormFlowRuleEvaluator,
  FormFlowRuleValidator,
  FormFlowSchemaError,
  validateFormFlowDefinition,
  type FieldControlType,
  type FieldDefinition,
  type FieldRuleDefinition,
  type FieldRuleGroupDefinition,
  type FormFlowDefinition,
  type RuleOperatorKey,
} from "../src";
import { generateId } from "../src/utility/id-helper";

const field = (id: string, type: FieldControlType): FieldDefinition => ({ id, label: id, type });
const condition = (operator: RuleOperatorKey, value?: unknown, source = "source"): FieldRuleDefinition =>
  ({ ruleId: "rule", conditionFieldId: source, operator, value });
const group = (...rules: FieldRuleGroupDefinition["rules"]): FieldRuleGroupDefinition =>
  ({ groupId: "group", ruleType: "visibleIf", operator: "and", rules });
const definition = (rule: FieldRuleDefinition, type: FieldControlType = "text"): FormFlowDefinition => ({
  formId: "form",
  fields: [{ ...field("target", "text"), visibleIf: group(rule) }, field("source", type)],
});
const visible = (rule: FieldRuleDefinition, source: unknown, type: FieldControlType = "text") =>
  FormFlowRuleEvaluator.evaluateDefinition(definition(rule, type), { source }).target.visible;

describe("stored rules and runtime values", () => {
  it.each([
    ["eq", "x", "text"], ["neq", "x", "text"],
    ["lt", 18, "number"], ["lte", 18, "number"], ["gt", 18, "number"], ["gte", 18, "number"],
    ["contains", "x", "text"], ["startsWith", "x", "text"], ["endsWith", "x", "text"],
    ["in", ["x"], "text"], ["lengthEquals", 2, "text"],
    ["dateBefore", "2026-03-01", "date"], ["dateAfter", "2026-03-01", "date"],
    ["isTrue", undefined, "checkbox"], ["isFalse", undefined, "checkbox"], ["truthy", undefined, "checkbox"],
  ] as const)("returns false for missing source with %s, including leaf negation", (operator, value, type) => {
    const rule = condition(operator, Array.isArray(value) ? [...value] : value);
    expect(visible(rule, undefined, type)).toBe(false);
    expect(visible({ ...rule, not: true }, null, type)).toBe(false);
  });

  it.each([[undefined, true], [null, true], ["", true], [[], true], [0, false], [false, false]])(
    "treats %j as empty = %s",
    (value, empty) => {
      expect(visible(condition("isEmpty"), value)).toBe(empty);
      expect(visible(condition("isNotEmpty"), value)).toBe(!empty);
    },
  );

  it("uses strict scalar membership, list intersection, and string or list containment", () => {
    expect(visible(condition("in", [1]), "1", "singleSelect")).toBe(false);
    expect(visible(condition("in", [1, "b"]), ["a", "b"], "multipleSelect")).toBe(true);
    expect(visible(condition("in", ["b"]), ["a"], "multipleSelect")).toBe(false);
    expect(visible(condition("contains", "foo"), "food")).toBe(true);
    expect(visible(condition("contains", "foo"), ["food"], "multipleSelect")).toBe(false);
    expect(visible(condition("contains", "foo"), ["foo"], "multipleSelect")).toBe(true);
    expect(visible(condition("eq", ["a", 1]), ["a", 1], "multipleSelect")).toBe(true);
    expect(visible(condition("eq", ["a", 1]), [1, "a"], "multipleSelect")).toBe(false);
  });

  it("orders serializable calendar dates and timestamp offsets", () => {
    expect(visible(condition("dateAfter", "2025-01-01"), "2026-01-01", "date")).toBe(true);
    expect(visible(condition("dateAfter", "2025-01-01"), new Date("2026-01-01"), "date")).toBe(false);
    expect(visible(condition("lt", "2026-01-01T10:00:00Z"), "2026-01-01T10:30:00+02:00", "date")).toBe(true);
    expect(visible(condition("dateBefore", "2026-03-01"), "2026-02-29", "date")).toBe(false);
    expect(() => visible(condition("in", ["2026-02-29"]), "2026-01-01", "date")).toThrow(FormFlowSchemaError);
  });

  it.each([["eq", { var: "account.tier" }], ["var", "account.tier"]] as const)(
    "round trips a strict comparison via %s and tracks updates on either path",
    (operator, ref) => {
      const form = JSON.parse(JSON.stringify(definition(condition(operator, ref), "singleSelect"))) as FormFlowDefinition;
      form.ruleContextFields = [field("account.tier", "singleSelect")];
      const graph = new FormFlowDependencyGraph(form);
      const values = { source: 1, account: { tier: 1 } };
      expect(validateFormFlowDefinition(form).valid).toBe(true);
      expect(FormFlowRuleEvaluator.evaluateDefinition(form, values).target.visible).toBe(true);
      expect(FormFlowRuleEvaluator.evaluateDefinition(form, { ...values, account: { tier: "1" } }).target.visible).toBe(false);
      expect(FormFlowRuleEvaluator.evaluateDefinition(form, { source: 1 }).target.visible).toBe(false);
      expect(graph.getSourceFieldIds()).toEqual(["source", "account.tier"]);
      for (const id of ["source", "account", "account.tier"]) {
        expect(graph.getDependentFields(id)).toEqual(new Set(["target"]));
        expect(FormFlowRuleEvaluator.evaluateDependentsFields(id, form.fields, values, graph).target.visible).toBe(true);
      }
    },
  );

  it("preserves boolean algebra for duplicate and contradictory conditions", () => {
    const eq = condition("eq", "x");
    const neq = condition("neq", "x");
    const result = (rules: FieldRuleGroupDefinition["rules"]) =>
      FormFlowRuleEvaluator.evaluateFields([
        field("source", "text"),
        { ...field("target", "text"), visibleIf: group(...rules) },
      ], { source: "x" }).target.visible;
    expect(result([eq, eq])).toBe(true);
    expect(result([eq, neq])).toBe(false);
  });

  it("terminates field dependency cycles and evaluates the same value snapshot", () => {
    const form: FormFlowDefinition = {
      formId: "cycle",
      fields: [
        { ...field("a", "text"), visibleIf: group(condition("eq", "active", "b")) },
        { ...field("b", "text"), visibleIf: group(condition("eq", "active", "a")) },
      ],
    };
    const graph = new FormFlowDependencyGraph(form);
    expect(graph.getDependentFields("a")).toEqual(new Set(["b", "a"]));
    expect(FormFlowRuleEvaluator.evaluateDefinition(form, { a: "", b: "active" }))
      .toMatchObject({ a: { visible: true }, b: { visible: false } });
  });
});

describe("schema errors", () => {
  it.each([
    ["UNKNOWN_OPERATOR", (form: FormFlowDefinition) => { (form.fields[0].visibleIf!.rules[0] as FieldRuleDefinition).operator = "wrong" as RuleOperatorKey; }],
    ["INVALID_GROUP_OPERATOR", (form: FormFlowDefinition) => { form.fields[0].visibleIf!.operator = "xor" as "and"; }],
    ["EMPTY_GROUP", (form: FormFlowDefinition) => { form.fields[0].visibleIf!.rules = []; }],
    ["DUPLICATE_FIELD_ID", (form: FormFlowDefinition) => { form.fields.push(field("source", "text")); }],
    ["UNKNOWN_FIELD", (form: FormFlowDefinition) => { form.fields.pop(); }],
    ["INCOMPATIBLE_OPERATOR", (form: FormFlowDefinition) => { form.fields[0].visibleIf!.rules = [condition("isTrue")]; }],
    ["MISSING_VALUE", (form: FormFlowDefinition) => { form.fields[0].visibleIf!.rules = [condition("eq")]; }],
    ["INVALID_DATE", (form: FormFlowDefinition) => {
      form.fields[1].type = "date";
      form.fields[0].visibleIf!.rules = [condition("dateAfter", "2026-02-30")];
    }],
    ["UNKNOWN_FIELD", (form: FormFlowDefinition) => { form.fields[0].visibleIf!.rules = [condition("eq", { var: "missing" })]; }],
  ] as const)("rejects %s with a path and typed failure", (code, invalidate) => {
    const form = definition(condition("eq", "x"));
    invalidate(form);
    const result = validateFormFlowDefinition(form);
    expect(result).toMatchObject({
      valid: false,
      diagnostics: [expect.objectContaining({ code, path: expect.stringMatching(/^\$\./), message: expect.any(String) })],
    });
    try {
      FormFlowRuleEvaluator.evaluateDefinition(form, { source: "x" });
      throw new Error("Expected schema failure");
    } catch (error) {
      expect(error).toBeInstanceOf(FormFlowSchemaError);
      expect((error as FormFlowSchemaError).diagnostics).toEqual(result.diagnostics);
    }
  });

  it("bounds nesting and node counts and detects cyclic group objects", () => {
    const form = definition(condition("eq", "x"));
    let root = form.fields[0].visibleIf!;
    for (let index = 0; index < 5_000; index++) root = group(root);
    form.fields[0].visibleIf = root;
    expect(validateFormFlowDefinition(form)).toMatchObject({ diagnostics: [{ code: "MAX_DEPTH" }] });
    expect(() => FormFlowRuleEvaluator.evaluateDefinition(form, {})).toThrow(FormFlowSchemaError);
    expect(() => new FormFlowDependencyGraph(form)).toThrow(FormFlowSchemaError);
    form.fields[0].visibleIf = group(group(condition("eq", "x")));
    expect(validateFormFlowDefinition(form, { maxDepth: 1 })).toMatchObject({ diagnostics: [{ code: "MAX_DEPTH" }] });
    expect(validateFormFlowDefinition(form, { maxNodes: 1 })).toMatchObject({ diagnostics: [{ code: "MAX_NODES" }] });
    expect(validateFormFlowDefinition(form, { maxDepth: 2, maxNodes: 3 }).valid).toBe(true);
    root.rules = [root];
    form.fields[0].visibleIf = root;
    expect(validateFormFlowDefinition(form)).toMatchObject({ diagnostics: [{ code: "CYCLIC_RULE_TREE" }] });
  });

  it("reports incomplete editor values for checkbox, number and incompatible operators", () => {
    expect(FormFlowRuleValidator.validate(condition("eq"), "checkbox").isComplete).toBe(false);
    expect(FormFlowRuleValidator.validate(condition("eq", Infinity), "number").isComplete).toBe(false);
    expect(FormFlowRuleValidator.validate(condition("isTrue"), "text").isComplete).toBe(false);
    expect(FormFlowRuleValidator.validate(condition("eq", 3), "singleSelect").isComplete).toBe(true);
  });
});

describe("instance and input isolation", () => {
  it("evaluates startsWith without installing global JSON Logic operations", () => {
    expect(visible(condition("startsWith", "pre"), "preview")).toBe(true);
    expect(visible(condition("endsWith", "view"), "preview")).toBe(true);
    expect(() => jsonLogic.apply({ startsWith: ["preview", "pre"] } as never)).toThrow(/Unrecognized/);
    expect(() => jsonLogic.apply({ endsWith: ["preview", "view"] } as never)).toThrow(/Unrecognized/);
  });

  it("does not share mutable picker state or expose registry arrays", () => {
    const first = createOperatorRegistry();
    const second = createOperatorRegistry();
    first.patch({ gt: { disallowedTypes: ["date"] } });
    first.get("gt")?.disallowedTypes?.push("number");
    const operators = first.getAll().gt?.allowedTypes;
    if (Array.isArray(operators)) operators.push("text");
    expect(first.get("gt")?.disallowedTypes).toEqual(["date"]);
    expect(second.get("gt")?.disallowedTypes).toBeUndefined();
    expect(FormFlowOperatorRegistry.get("gt")?.allowedTypes).toEqual(["number", "slider", "date"]);
    first.reset();
    expect(first.get("gt")).toEqual(second.get("gt"));
  });

  it("copies list defaults in and out", () => {
    const caller = ["tag"];
    FormFlowPrimitives.init({ list: caller });
    caller.push("caller");
    FormFlowPrimitives.get().list.push("leak");
    expect(FormFlowPrimitives.getFieldTypeDefaultValue("multipleSelect")).toEqual(["tag"]);
    FormFlowPrimitives.reset();
    expect(FormFlowPrimitives.get().list).toEqual([]);
  });

  it("does not freeze shared input nodes in builder and workspace", () => {
    const node = condition("eq", "x");
    const root = group(node);
    const builder = createRuleBuilderHelpers();
    const next = builder.toggleRootGroupNot(builder.createState({ rootGroup: root }));
    expect(root.not).toBeUndefined();
    expect(next.state.rootGroup.not).toBe(true);
    expect(Object.isFrozen(node)).toBe(false);
    const helpers = createFieldRuleWorkspaceHelpers();
    const form = definition(node);
    const replacement = { ...form.fields[0], visibleIf: group(node) };
    helpers.updateField(form, helpers.createState(), replacement);
    expect(Object.isFrozen(replacement)).toBe(false);
    expect(Object.isFrozen(node)).toBe(false);
  });

  it("generates version 4 IDs with native crypto and a Web Crypto byte fallback", () => {
    const native = jest.fn(() => "a0b1c2d3-e4f5-4a6b-89ab-cd0123456789" as const);
    expect(generateId({ randomUUID: native, getRandomValues: globalThis.crypto.getRandomValues })).toBe(native.mock.results[0].value);
    expect(generateId({ getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) }))
      .toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(generateId()).not.toBe(generateId());
  });
});
