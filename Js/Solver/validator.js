/**
 * Solution Validator
 * Slitherlink Generator
 *
 * 獨立驗證數迴解答是否合法。
 *
 * 驗證項目：
 * 1. 邊狀態是否合法。
 * 2. 每個頂點的度數只能為 0 或 2。
 * 3. 每個數字線索都符合周圍 ON 邊數量。
 * 4. 所有 ON 邊必須形成唯一一個封閉迴路。
 */

import { Board } from "../core/board.js";
import { EdgeManager } from "../core/edge-manager.js";
import { Topology } from "../core/topology.js";
import { EDGE_CONFIG } from "../config.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class SolutionValidator {
  /**
   * 驗證完整解答。
   */
  static validate(puzzle, solution) {
    const errors = [];

    if (!puzzle || typeof puzzle !== "object") {
      return {
        valid: false,
        errors: ["Invalid puzzle data."]
      };
    }

    let board;

    try {
      board = new Board(puzzle.width, puzzle.height);
    } catch (error) {
      return {
        valid: false,
        errors: [`Invalid board: ${error.message}`]
      };
    }

    if (
      !Array.isArray(puzzle.clues) &&
      !(puzzle.clues instanceof Int8Array)
    ) {
      return {
        valid: false,
        errors: ["Invalid clue array."]
      };
    }

    if (puzzle.clues.length !== board.cellCount) {
      return {
        valid: false,
        errors: ["Clue array length does not match board."]
      };
    }

    for (let i = 0; i < puzzle.clues.length; i++) {
      const clue = puzzle.clues[i];

      if (
        !Number.isInteger(clue) ||
        clue < -1 ||
        clue > 4
      ) {
        errors.push(`Invalid clue at cell ${i}.`);
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        errors
      };
    }

    if (
      !Array.isArray(solution) &&
      !(solution instanceof Int8Array)
    ) {
      return {
        valid: false,
        errors: ["Invalid solution array."]
      };
    }

    if (solution.length !== board.edgeCount) {
      return {
        valid: false,
        errors: ["Solution edge count does not match board."]
      };
    }

    for (let i = 0; i < solution.length; i++) {
      if (
        solution[i] !== OFF &&
        solution[i] !== ON
      ) {
        errors.push(`Invalid or unresolved edge at index ${i}.`);
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        errors
      };
    }

    board.clues.set(puzzle.clues);

    const edgeManager = new EdgeManager(board);

    try {
      edgeManager.loadStates(solution);
    } catch (error) {
      return {
        valid: false,
        errors: [`Invalid edge states: ${error.message}`]
      };
    }

    const topology = new Topology(board, edgeManager);

    const clueValidation =
      SolutionValidator.validateClues(board, edgeManager);

    const degreeValidation =
      SolutionValidator.validateDegrees(board, edgeManager);

    const loopValidation =
      SolutionValidator.validateSingleLoop(topology, edgeManager);

    errors.push(...clueValidation.errors);
    errors.push(...degreeValidation.errors);
    errors.push(...loopValidation.errors);

    return {
      valid: errors.length === 0,
      errors,
      statistics: {
        totalEdges: edgeManager.edgeCount,
        selectedEdges: edgeManager.getStatistics().on,
        clueChecks: board.cellCount,
        vertexChecks: board.vertexCount,
        connectedComponents: topology.getComponentCount(),
        loopCount: topology.getLoopCount()
      }
    };
  }

  /**
   * 驗證所有格子的數字線索。
   */
  static validateClues(board, edgeManager) {
    const errors = [];
    let checked = 0;

    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const clue = board.getClue(x, y);

        if (clue === -1) {
          continue;
        }

        const actual = edgeManager.getCellOnCount(x, y);

        checked++;

        if (actual !== clue) {
          errors.push(
            `Clue mismatch at (${x}, ${y}): expected ${clue}, got ${actual}.`
          );
        }
      }
    }

    return {
      valid: errors.length === 0,
      checked,
      errors
    };
  }

  /**
   * 驗證所有頂點的度數。
   */
  static validateDegrees(board, edgeManager) {
    const errors = [];

    const topology = new Topology(board, edgeManager);
    const degrees = topology.calculateDegrees();

    for (let vertexIndex = 0; vertexIndex < degrees.length; vertexIndex++) {
      const degree = degrees[vertexIndex];

      if (degree !== 0 && degree !== 2) {
        const { x, y } =
          board.vertexCoordinates(vertexIndex);

        errors.push(
          `Invalid vertex degree at (${x}, ${y}): ${degree}.`
        );
      }
    }

    return {
      valid: errors.length === 0,
      checked: degrees.length,
      errors
    };
  }

  /**
   * 驗證所有 ON 邊形成唯一封閉迴路。
   */
  static validateSingleLoop(topology, edgeManager) {
    const errors = [];

    const selectedEdges = edgeManager.getStatistics().on;

    if (selectedEdges === 0) {
      errors.push("Solution contains no selected edges.");

      return {
        valid: false,
        componentCount: 0,
        loopCount: 0,
        errors
      };
    }

    const invalidVertices =
      topology.getInvalidDegreeVertices();

    if (invalidVertices.length > 0) {
      errors.push(
        "Solution contains vertices with invalid degrees."
      );
    }

    const components = topology.getConnectedComponents();

    if (components.length !== 1) {
      errors.push(
        `Solution must contain exactly one connected component, found ${components.length}.`
      );
    }

    const loopCount = components.filter(
      component => component.isLoop
    ).length;

    if (loopCount !== 1) {
      errors.push(
        `Solution must contain exactly one closed loop, found ${loopCount}.`
      );
    }

    return {
      valid: errors.length === 0,
      componentCount: components.length,
      loopCount,
      errors
    };
  }

  /**
   * 驗證單一封閉迴路是否涵蓋所有選取邊。
   */
  static validateAllSelectedEdges(topology, edgeManager) {
    const components = topology.getConnectedComponents();

    if (components.length !== 1) {
      return {
        valid: false,
        errors: ["Selected edges are not fully connected."]
      };
    }

    const component = components[0];
    const selectedEdges = edgeManager.getOnEdges();

    if (component.edges.length !== selectedEdges.length) {
      return {
        valid: false,
        errors: ["Some selected edges are missing from the loop."]
      };
    }

    return {
      valid: component.isLoop,
      errors: component.isLoop
        ? []
        : ["Selected edges do not form a closed loop."]
    };
  }

  /**
   * 驗證指定格子的線索。
   */
  static validateSingleClue(board, edgeManager, cellIndex) {
    if (
      !Number.isInteger(cellIndex) ||
      cellIndex < 0 ||
      cellIndex >= board.cellCount
    ) {
      throw new RangeError("Invalid cell index.");
    }

    const { x, y } = board.cellCoordinates(cellIndex);
    const clue = board.getClue(x, y);

    if (clue === -1) {
      return {
        valid: true,
        skipped: true,
        expected: null,
        actual: null
      };
    }

    const actual = edgeManager.getCellOnCount(x, y);

    return {
      valid: actual === clue,
      skipped: false,
      expected: clue,
      actual
    };
  }

  /**
   * 驗證指定頂點的度數。
   */
  static validateSingleVertex(board, edgeManager, vertexIndex) {
    if (
      !Number.isInteger(vertexIndex) ||
      vertexIndex < 0 ||
      vertexIndex >= board.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }

    const { x, y } = board.vertexCoordinates(vertexIndex);
    const degree = edgeManager.getVertexOnCount(x, y);

    return {
      valid: degree === 0 || degree === 2,
      degree,
      coordinates: { x, y }
    };
  }

  /**
   * 驗證答案是否與生成時的原始答案完全一致。
   *
   * 用於檢查生成過程是否意外修改了答案。
   */
  static matchesExpectedSolution(actual, expected) {
    if (
      !actual ||
      !expected ||
      actual.length !== expected.length
    ) {
      return false;
    }

    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== expected[i]) {
        return false;
      }
    }

    return true;
  }
}

/**
 * 驗證數迴題目的完整解答。
 */
export function validateSolution(puzzle, solution) {
  return SolutionValidator.validate(puzzle, solution);
}

/**
 * 驗證數迴題目的線索。
 */
export function validateClues(board, edgeManager) {
  return SolutionValidator.validateClues(board, edgeManager);
}

/**
 * 驗證數迴題目的單一封閉迴路。
 */
export function validateSingleLoop(board, edgeManager) {
  const topology = new Topology(board, edgeManager);

  return SolutionValidator.validateSingleLoop(
    topology,
    edgeManager
  );
}
