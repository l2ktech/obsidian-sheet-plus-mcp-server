/**
 * @module ObsidianSheetPlusSetFilterCriteriaTool Logic
 * @description
 * Contains the logic for the Obsidian Sheet Plus Set Filter Criteria tool.
 */

import { ObsidianSheetPlusRestApiService } from "../../../services/obsidianSheetPlusRestAPI/index.js";

const CONDITION_OPERATORS = new Set([
  "equals",
  "notEquals",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
  "contains",
  "notContains",
  "beginsWith",
  "endsWith",
]);

function toAbsoluteColumnIndex(column: unknown): number {
  if (Number.isInteger(column) && (column as number) >= 0) {
    return column as number;
  }

  if (typeof column === "string" && /^[A-Za-z]+$/.test(column)) {
    let index = 0;
    for (const character of column.toUpperCase()) {
      index = index * 26 + character.charCodeAt(0) - 64;
    }
    return index - 1;
  }

  throw new Error("column is required and must be an absolute 0-based index or a column letter such as R");
}

function requireValues(criteria: any): any[] {
  if (!Array.isArray(criteria.values) || criteria.values.length === 0) {
    throw new Error(`Filter type '${criteria.type}' requires at least one value`);
  }
  return criteria.values;
}

function getRangeStartColumn(range: string): number {
  const match = range.match(/^\$?([A-Za-z]+)\$?\d+/);
  if (!match) {
    throw new Error(`Unable to determine the start column from range '${range}'`);
  }
  return toAbsoluteColumnIndex(match[1]);
}

function compareValues(actual: any, expected: any, operator: string): boolean {
  const actualText = actual == null ? "" : String(actual);
  const expectedText = expected == null ? "" : String(expected);

  if (operator === "equals") return actualText === expectedText;
  if (operator === "notEquals") return actualText !== expectedText;
  if (operator === "contains") return actualText.includes(expectedText);
  if (operator === "notContains") return !actualText.includes(expectedText);
  if (operator === "beginsWith") return actualText.startsWith(expectedText);
  if (operator === "endsWith") return actualText.endsWith(expectedText);

  const actualNumber = Number(actual);
  const expectedNumber = Number(expected);
  const numeric = Number.isFinite(actualNumber) && Number.isFinite(expectedNumber);
  const left: any = numeric ? actualNumber : actualText;
  const right: any = numeric ? expectedNumber : expectedText;

  if (operator === "greaterThan") return left > right;
  if (operator === "greaterThanOrEqual") return left >= right;
  if (operator === "lessThan") return left < right;
  if (operator === "lessThanOrEqual") return left <= right;
  return false;
}

async function materializeConditionCriteria(
  obsidianSheetPlusService: ObsidianSheetPlusRestApiService,
  sheetName: string | undefined,
  range: string,
  absoluteColumn: number,
  criteria: any,
  requestContext: any,
): Promise<any> {
  if (criteria.type !== "condition") {
    return criteria;
  }

  const data = await obsidianSheetPlusService.getSheetData(sheetName, range, requestContext);
  const relativeColumn = absoluteColumn - getRangeStartColumn(range);
  if (
    relativeColumn < 0
    || !Array.isArray(data)
    || data.some((row) => Array.isArray(row) && relativeColumn >= row.length)
  ) {
    throw new Error(`Column ${absoluteColumn} is outside filter range '${range}'`);
  }

  const matchingValues = data
    .slice(1)
    .filter((row) => Array.isArray(row) && compareValues(row[relativeColumn], criteria.condition.value, criteria.condition.operator))
    .map((row) => row[relativeColumn] == null ? "" : String(row[relativeColumn]));

  return { type: "value", values: [...new Set(matchingValues)] };
}

function normalizeCriteria(criteria: any): any {
  if (criteria.type === "value") {
    return { type: "value", values: requireValues(criteria).map(String) };
  }

  if (criteria.type === "condition") {
    if (!criteria.condition || !CONDITION_OPERATORS.has(criteria.condition.operator)) {
      throw new Error("Filter type 'condition' requires a supported condition operator and value");
    }
    return {
      type: "condition",
      condition: {
        operator: criteria.condition.operator,
        value: String(criteria.condition.value),
      },
    };
  }

  if (criteria.type === "equals") {
    return { type: "value", values: requireValues(criteria).map(String) };
  }

  if (CONDITION_OPERATORS.has(criteria.type)) {
    const [value] = requireValues(criteria);
    return {
      type: "condition",
      condition: { operator: criteria.type, value: String(value) },
    };
  }

  throw new Error(`Filter type '${criteria.type}' is not supported by Sheet Plus 2.12.14`);
}

export async function setFilterCriteria(
  obsidianSheetPlusService: ObsidianSheetPlusRestApiService,
  sheetName: string | undefined,
  range: string,
  column: number | string | undefined,
  criteria: any,
  logger: any,
  requestContext: any,
) {
  try {
    const targetSheet = sheetName || "active sheet";
    logger.info(`Setting filter criteria for range ${range} in sheet: ${targetSheet}`, requestContext);
    const absoluteColumn = toAbsoluteColumnIndex(column ?? criteria.column);
    const normalizedCriteria = normalizeCriteria(criteria);
    const pluginCriteria = await materializeConditionCriteria(
      obsidianSheetPlusService,
      sheetName,
      range,
      absoluteColumn,
      normalizedCriteria,
      requestContext,
    );
    const response = await obsidianSheetPlusService.setFilterCriteria(
      sheetName,
      range,
      absoluteColumn,
      pluginCriteria,
      requestContext,
    );
    logger.info(`Filter criteria set successfully for range ${range} in sheet: ${targetSheet}`, requestContext);
    
    return {
      success: true,
      data: response,
    };
  } catch (error) {
    const targetSheet = sheetName || "active sheet";
    logger.error(`Error setting filter criteria for range ${range} in sheet: ${targetSheet}`, error, requestContext);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
