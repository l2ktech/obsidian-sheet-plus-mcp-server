/**
 * @module ObsidianSheetPlusAddConditionalFormattingTool Logic
 * @description
 * Contains the logic for the Obsidian Sheet Plus Add Conditional Formatting tool.
 */

import { ObsidianSheetPlusRestApiService } from "../../../services/obsidianSheetPlusRestAPI/index.js";

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeDateCondition(condition: any): { ruleType: string; condition: any } {
  const offsets: Record<string, number> = { yesterday: -1, today: 0, tomorrow: 1 };
  if (!(condition.dateOperator in offsets)) {
    throw new Error(`Date operator '${condition.dateOperator}' is not supported by the Sheet Plus 2.12.14 compatibility layer`);
  }

  const date = new Date();
  date.setDate(date.getDate() + offsets[condition.dateOperator]);
  return { ruleType: "text", condition: { textOperator: "contains", text: formatLocalDate(date) } };
}

async function normalizeAverageCondition(
  obsidianSheetPlusService: ObsidianSheetPlusRestApiService,
  sheetName: string | undefined,
  range: string,
  condition: any,
  requestContext: any,
): Promise<{ ruleType: string; condition: any }> {
  const data = await obsidianSheetPlusService.getSheetData(sheetName, range, requestContext);
  const values = (Array.isArray(data) ? data.flat() : []).map(Number).filter(Number.isFinite);
  if (values.length === 0) {
    throw new Error(`Average rule range '${range}' contains no numeric values`);
  }

  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const operators: Record<string, string> = {
    above: "greaterThan",
    below: "lessThan",
    equalOrAbove: "greaterThanOrEqual",
    equalOrBelow: "lessThanOrEqual",
    aboveOrBelow: "notEqual",
  };
  const operator = operators[condition.averageOperator];
  if (!operator) {
    throw new Error(`Average operator '${condition.averageOperator}' is not supported`);
  }
  return { ruleType: "number", condition: { operator, value1: average } };
}

export async function addConditionalFormatting(
  obsidianSheetPlusService: ObsidianSheetPlusRestApiService,
  sheetName: string | undefined,
  range: string,
  ruleType: string,
  condition: any,
  format: any | undefined,
  logger: any,
  requestContext: any,
) {
  try {
    const targetSheet = sheetName || "active sheet";
    
    // Convert string condition back to object if needed
    let processedCondition = condition;
    if (typeof condition === 'string') {
      try {
        processedCondition = JSON.parse(condition);
        logger.info(`Converted string condition to object: ${condition.substring(0, 100)}...`, requestContext);
      } catch (parseError) {
        logger.warn(`Failed to parse condition string: ${(parseError as Error).message}`, requestContext);
      }
    }
    
    // Convert string format back to object if needed
    let processedFormat = format;
    if (typeof format === 'string') {
      try {
        processedFormat = JSON.parse(format);
        logger.info(`Converted string format to object: ${format.substring(0, 100)}...`, requestContext);
      } catch (parseError) {
        logger.warn(`Failed to parse format string: ${(parseError as Error).message}`, requestContext);
      }
    }
    
    let processedRuleType = ruleType;
    if (ruleType === "date") {
      const normalized = normalizeDateCondition(processedCondition);
      processedRuleType = normalized.ruleType;
      processedCondition = normalized.condition;
    } else if (ruleType === "average") {
      const normalized = await normalizeAverageCondition(
        obsidianSheetPlusService,
        sheetName,
        range,
        processedCondition,
        requestContext,
      );
      processedRuleType = normalized.ruleType;
      processedCondition = normalized.condition;
    }

    logger.info(`Adding conditional formatting to range ${range} in sheet: ${targetSheet}`, requestContext);
    const response = await obsidianSheetPlusService.addConditionalFormatting(sheetName, range, processedRuleType, processedCondition, processedFormat, requestContext);
    logger.info(`Conditional formatting added successfully to range ${range} in sheet: ${targetSheet}`, requestContext);
    
    return {
      success: true,
      data: response,
    };
  } catch (error) {
    const targetSheet = sheetName || "active sheet";
    logger.error(`Error adding conditional formatting to range ${range} in sheet: ${targetSheet}`, error, requestContext);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
