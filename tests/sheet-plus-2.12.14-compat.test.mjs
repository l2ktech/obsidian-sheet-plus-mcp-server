import assert from "node:assert/strict";
import test from "node:test";

process.env.OBSIDIAN_SHEET_PLUS_API_KEY ||= "test-only-key";
process.env.OBSIDIAN_SHEET_PLUS_BASE_URL ||= "http://127.0.0.1:33000";

const { addConditionalFormatting } = await import("../dist/mcp-server/tools/obsidianSheetPlusAddConditionalFormattingTool/logic.js");
const { setFilterCriteria } = await import("../dist/mcp-server/tools/obsidianSheetPlusSetFilterCriteriaTool/logic.js");
const { setRangeStyle } = await import("../dist/mcp-server/tools/obsidianSheetPlusSetRangeStyleTool/logic.js");
const { ObsidianSheetPlusRestApiService } = await import("../dist/services/obsidianSheetPlusRestAPI/service.js");

const logger = {
  debug() {},
  error() {},
  info() {},
  warn() {},
};
const context = {};

test("set_filter_criteria accepts the legacy nested column and emits an absolute index", async () => {
  let received;
  const service = {
    async setFilterCriteria(...args) {
      received = args;
      return { success: true };
    },
  };

  const result = await setFilterCriteria(
    service,
    "演示",
    "A48:F55",
    undefined,
    { column: "C", type: "equals", values: ["高"] },
    logger,
    context,
  );

  assert.equal(result.success, true);
  assert.deepEqual(received.slice(0, 4), [
    "演示",
    "A48:F55",
    2,
    { type: "value", values: ["高"] },
  ]);
});

test("set_filter_criteria materializes a condition into the plugin value-filter format", async () => {
  let received;
  const service = {
    async getSheetData() {
      return [
        ["项目", "优先级", "得分"],
        ["A", "中", 10],
        ["B", "高", 20],
        ["C", "高", 15],
      ];
    },
    async setFilterCriteria(...args) {
      received = args;
      return { success: true };
    },
  };

  const result = await setFilterCriteria(
    service,
    "演示",
    "A1:C4",
    "C",
    { type: "condition", condition: { operator: "greaterThan", value: 12 } },
    logger,
    context,
  );

  assert.equal(result.success, true);
  assert.equal(received[2], 2);
  assert.deepEqual(received[3], { type: "value", values: ["20", "15"] });
});

test("set_filter_criteria rejects a column outside the filter range", async () => {
  let called = false;
  const service = {
    async getSheetData() {
      return [["A", "B"], [1, 2]];
    },
    async setFilterCriteria() {
      called = true;
    },
  };

  const result = await setFilterCriteria(
    service,
    undefined,
    "A1:B2",
    "C",
    { type: "condition", condition: { operator: "equals", value: 2 } },
    logger,
    context,
  );

  assert.equal(result.success, false);
  assert.match(result.error, /outside filter range/);
  assert.equal(called, false);
});

test("REST service sends column at the top level", async () => {
  const service = Object.create(ObsidianSheetPlusRestApiService.prototype);
  service._request = async (request) => request;

  const request = await service.setFilterCriteria(
    "演示",
    "A48:F55",
    2,
    { type: "value", values: ["高"] },
    context,
  );

  assert.equal(request.url, "/set_filter_criteria");
  assert.deepEqual(request.data, {
    sheetName: "演示",
    range: "A48:F55",
    column: 2,
    criteria: { type: "value", values: ["高"] },
  });
});

test("all row, column, resize, size, and merge REST methods remain buildable", async () => {
  const service = Object.create(ObsidianSheetPlusRestApiService.prototype);
  service._request = async (request) => request;

  const cases = [
    ["insertRows", { rowIndex: 1, numberOfRows: 2 }, "/insert_rows"],
    ["deleteRows", { rowIndex: 1, numberOfRows: 2 }, "/delete_rows"],
    ["insertColumns", { columnIndex: 1, numberOfColumns: 2 }, "/insert_columns"],
    ["deleteColumns", { columnIndex: 1, numberOfColumns: 2 }, "/delete_columns"],
    ["autoResizeRows", { startRow: 1, numberOfRows: 2 }, "/auto_resize_rows"],
    ["autoResizeColumns", { startColumn: 1, numberOfColumns: 2 }, "/auto_resize_columns"],
    ["getMaxRows", { sheetName: "演示" }, "/get_max_rows"],
    ["getMaxColumns", { sheetName: "演示" }, "/get_max_columns"],
    ["mergeCells", { range: "A1:B2" }, "/merge_cells"],
    ["unmergeCells", { range: "A1:B2" }, "/unmerge_cells"],
  ];

  for (const [method, params, url] of cases) {
    assert.equal(typeof service[method], "function", `${method} should be available`);
    const request = await service[method](params, context);
    assert.equal(request.url, url);
  }
});

test("range style maps MCP alignment names to Sheet Plus 2.12.14", async () => {
  let received;
  const service = {
    async setRangeStyle(params) {
      received = params;
      return { success: true };
    },
  };

  await setRangeStyle(service, logger, context, {
    range: "A1",
    style: { horizontalAlignment: "right", verticalAlignment: "center" },
  });

  assert.deepEqual(received.style, { horizontalAlign: "normal", verticalAlign: "middle" });
});

test("date and average conditional rules are converted to supported rules", async () => {
  const calls = [];
  const service = {
    async getSheetData() {
      return [[10], [20], [30]];
    },
    async addConditionalFormatting(...args) {
      calls.push(args);
      return { success: true };
    },
  };

  await addConditionalFormatting(
    service,
    "演示",
    "A1:A3",
    "date",
    { dateOperator: "today" },
    {},
    logger,
    context,
  );
  await addConditionalFormatting(
    service,
    "演示",
    "A1:A3",
    "average",
    { averageOperator: "above" },
    {},
    logger,
    context,
  );

  assert.equal(calls[0][2], "text");
  assert.equal(calls[0][3].textOperator, "contains");
  assert.match(calls[0][3].text, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(calls[1][2], "number");
  assert.deepEqual(calls[1][3], { operator: "greaterThan", value1: 20 });
});
