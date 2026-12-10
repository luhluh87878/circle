/**
 * Generation Validator
 * Slitherlink Generator
 *
 * 驗證生成流程中的迴路、線索與唯一解。
 *
 * 驗證項目：
 * 1. 棋盤尺寸與資料完整性。
 * 2. 原始迴路是否為單一簡單封閉迴路。
 * 3. 每個格子的線索是否正確。
 * 4. 最終題目是否具有唯一解。
 * 5. Solver 找到的唯一解是否與原始迴路完全一致。
 *
 * 注意：
 * 搜尋超時、節點上限或取消均不視為通過。
 */

import {
  EDGE_CONFIG,
  SOLVER_STATUS
} from "../config.js";

import { SolutionValidator } from "../solver/validator.js";
import { ConnectivityChecker } from "../solver/connectivity.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class GenerationValidator {
  constructor(board, edgeManager, options = {}) {
    if (!board || !edgeManager) {
      throw new TypeError(
        "Board and EdgeManager are required."
      );
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.options = {
      requireUnique:
        options.requireUnique ?? true,

      requireSolutionMatch:
        options.requireSolutionMatch ?? true,

      requireCompleteLoop:
        options.requireCompleteLoop ?? true
    };

    this.solutionValidator = new SolutionValidator(
      board,
      edgeManager
    );

    this.connectivityChecker = new ConnectivityChecker(
      board,
      edgeManager
    );

    this.lastResult = null;
  }

  /**
   * 驗證棋盤基本結構。
   */
  validateBoard() {
    const errors = [];

    const width = this.board.width;
    const height = this.board.height;

    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1
    ) {
      errors.push("INVALID_BOARD_DIMENSIONS");
    }

    if (
      this.board.cellCount !== width * height
    ) {
      errors.push("INVALID_CELL_COUNT");
    }

    if (
      this.edgeManager.edgeCount !==
      width * (height + 1) +
      height * (width + 1)
    ) {
      errors.push("INVALID_EDGE_COUNT");
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * 驗證原始迴路。
   *
   * 所有邊必須已確定，且恰好形成一個封閉迴路。
   */
  validateLoop() {
    const connectivity =
      this.connectivityChecker.checkComplete();

    if (!connectivity.valid) {
      return {
        valid: false,
        errors: [
          connectivity.reason ?? "INVALID_LOOP"
        ],
        details: connectivity
      };
    }

    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length < 4) {
      return {
        valid: false,
        errors: ["LOOP_TOO_SHORT"]
      };
    }

    return {
      valid: true,
      errors: [],
      edgeCount: onEdges.length
    };
  }

  /**
   * 驗證每個格子的線索。
   *
   * 將目前迴路計算出的線索與題目資料比較。
   */
  validateClues(puzzle) {
    const errors = [];

    if (!puzzle || typeof puzzle !== "object") {
      return {
        valid: false,
        errors: ["INVALID_PUZZLE"]
      };
    }

    const clues = Array.isArray(puzzle)
      ? puzzle
      : puzzle.clues;

    if (!Array.isArray(clues)) {
      return {
        valid: false,
        errors: ["MISSING_CLUES"]
      };
    }

    const expectedLength =
      this.board.width * this.board.height;

    let flatClues;

    if (
      clues.length === this.board.height &&
      Array.isArray(clues[0])
    ) {
      if (
        clues.some(
          row =>
            !Array.isArray(row) ||
            row.length !== this.board.width
        )
      ) {
        return {
          valid: false,
          errors: ["INVALID_CLUE_MATRIX"]
        };
      }

      flatClues = clues.flat();
    } else {
      flatClues = clues;
    }

    if (flatClues.length !== expectedLength) {
      return {
        valid: false,
        errors: ["INVALID_CLUE_COUNT"]
      };
    }

    for (
      let index = 0;
      index < expectedLength;
      index++
    ) {
      const clue = flatClues[index];

      if (
        clue !== -1 &&
        (
          !Number.isInteger(clue) ||
          clue < 0 ||
          clue > 4
        )
      ) {
        errors.push({
          code: "INVALID_CLUE_VALUE",
          index,
          value: clue
        });
      }
    }

    if (errors.length > 0) {
      return {
        valid: false,
        errors
      };
    }

    const expectedClues =
      this.calculateExpectedClues();

    for (
      let index = 0;
      index < expectedLength;
      index++
    ) {
      const actual = flatClues[index];

      if (actual === -1) {
        continue;
      }

      if (actual !== expectedClues[index]) {
        errors.push({
          code: "CLUE_MISMATCH",
          index,
          expected: expectedClues[index],
          actual
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      checkedCells: expectedLength
    };
  }

  /**
   * 根據目前完整迴路重新計算所有格子的數字。
   */
  calculateExpectedClues() {
    const clues = [];

    for (
      let y = 0;
      y < this.board.height;
      y++
    ) {
      for (
        let x = 0;
        x < this.board.width;
        x++
      ) {
        const edges =
          this.edgeManager.getCellEdges(x, y);

        let count = 0;

        for (const edge of edges) {
          const state =
            this.edgeManager.getState(edge);

          if (state === ON) {
            count++;
          } else if (state !== OFF) {
            throw new Error(
              `Incomplete edge state at edge ${edge}.`
            );
          }
        }

        clues.push(count);
      }
    }

    return clues;
  }

  /**
   * 驗證 Solver 的搜尋狀態。
   */
  validateSolverStatus(solverResult) {
    if (!solverResult || typeof solverResult !== "object") {
      return {
        valid: false,
        errors: ["INVALID_SOLVER_RESULT"]
      };
    }

    if (solverResult.status === SOLVER_STATUS.UNSAT) {
      return {
        valid: false,
        errors: ["PUZZLE_HAS_NO_SOLUTION"]
      };
    }

    if (solverResult.status === SOLVER_STATUS.MULTIPLE) {
      return {
        valid: false,
        errors: ["PUZZLE_HAS_MULTIPLE_SOLUTIONS"]
      };
    }

    if (
      solverResult.status === SOLVER_STATUS.INCOMPLETE ||
      solverResult.status === SOLVER_STATUS.CANCELLED
    ) {
      return {
        valid: false,
        errors: ["SOLVER_DID_NOT_COMPLETE"]
      };
    }

    if (solverResult.status !== SOLVER_STATUS.UNIQUE) {
      return {
        valid: false,
        errors: ["UNKNOWN_SOLVER_STATUS"]
      };
    }

    if (
      solverResult.complete !== true ||
      solverResult.unique !== true ||
      solverResult.solutionCount !== 1
    ) {
      return {
        valid: false,
        errors: ["UNIQUE_SOLUTION_NOT_CONFIRMED"]
      };
    }

    if (
      !Array.isArray(solverResult.solutions) ||
      solverResult.solutions.length !== 1
    ) {
      return {
        valid: false,
        errors: ["INVALID_SOLUTION_DATA"]
      };
    }

    return {
      valid: true,
      errors: []
    };
  }

  /**
   * 驗證 Solver 解答是否與原始迴路相同。
   */
  validateSolutionMatch(solution) {
    if (
      !(solution instanceof Int8Array) &&
      !Array.isArray(solution)
    ) {
      return {
        valid: false,
        errors: ["INVALID_SOLUTION_FORMAT"]
      };
    }

    if (
      solution.length !== this.edgeManager.edgeCount
    ) {
      return {
        valid: false,
        errors: ["INVALID_SOLUTION_LENGTH"]
      };
    }

    const originalStates =
      this.edgeManager.states;

    const differences = [];

    for (
      let edge = 0;
      edge < this.edgeManager.edgeCount;
      edge++
    ) {
      const original = originalStates[edge];
      const candidate = solution[edge];

      if (
        original !== ON &&
        original !== OFF
      ) {
        return {
          valid: false,
          errors: ["ORIGINAL_LOOP_INCOMPLETE"]
        };
      }

      if (
        candidate !== ON &&
        candidate !== OFF
      ) {
        return {
          valid: false,
          errors: ["SOLUTION_CONTAINS_UNKNOWN_EDGE"]
        };
      }

      if (original !== candidate) {
        differences.push({
          edge,
          original,
          candidate
        });
      }
    }

    return {
      valid: differences.length === 0,
      errors: differences.length > 0
        ? ["SOLUTION_DOES_NOT_MATCH_ORIGINAL_LOOP"]
        : [],
      differences
    };
  }

  /**
   * 驗證 Solver 找到的解答本身是否合法。
   */
  validateSolvedSolution(puzzle, solution) {
    try {
      const result = this.solutionValidator.validate(
        puzzle,
        solution
      );

      if (!result || result.valid !== true) {
        return {
          valid: false,
          errors: result?.errors ?? [
            "SOLUTION_VALIDATION_FAILED"
          ]
        };
      }

      return {
        valid: true,
        errors: []
      };
    } catch (error) {
      return {
        valid: false,
        errors: [
          "SOLUTION_VALIDATION_EXCEPTION",
          error.message
        ]
      };
    }
  }

  /**
   * 執行完整生成驗證。
   *
   * puzzle：
   * {
   *   width,
   *   height,
   *   clues
   * }
   *
   * solverResult：
   * Solver.solve() 的回傳結果。
   */
  validate(puzzle, solverResult = null) {
    const checks = {};
    const errors = [];

    const originalState =
      new Int8Array(this.edgeManager.states);

    try {
      checks.board = this.validateBoard();

      if (!checks.board.valid) {
        errors.push(...checks.board.errors);

        return this.finish(false, checks, errors);
      }

      checks.loop = this.validateLoop();

      if (!checks.loop.valid) {
        errors.push(...checks.loop.errors);

        return this.finish(false, checks, errors);
      }

      checks.clues = this.validateClues(puzzle);

      if (!checks.clues.valid) {
        errors.push(...checks.clues.errors);

        return this.finish(false, checks, errors);
      }

      if (this.options.requireUnique) {
        checks.uniqueness =
          this.validateSolverStatus(solverResult);

        if (!checks.uniqueness.valid) {
          errors.push(...checks.uniqueness.errors);

          return this.finish(false, checks, errors);
        }

        const solution =
          solverResult.solutions[0];

        checks.solution =
          this.validateSolvedSolution(
            puzzle,
            solution
          );

        if (!checks.solution.valid) {
          errors.push(...checks.solution.errors);

          return this.finish(false, checks, errors);
        }

        if (this.options.requireSolutionMatch) {
          checks.solutionMatch =
            this.validateSolutionMatch(solution);

          if (!checks.solutionMatch.valid) {
            errors.push(
              ...checks.solutionMatch.errors
            );

            return this.finish(false, checks, errors);
          }
        }
      }

      return this.finish(true, checks, errors);
    } finally {
      this.edgeManager.loadStates(originalState);
    }
  }

  /**
   * 整理驗證結果。
   */
  finish(valid, checks, errors) {
    this.lastResult = {
      valid,
      checks,
      errors: [...errors],
      timestamp: Date.now()
    };

    return this.getResult();
  }

  /**
   * 取得最近一次驗證結果。
   */
  getResult() {
    if (!this.lastResult) {
      return null;
    }

    return {
      ...this.lastResult,
      checks: {
        ...this.lastResult.checks
      },
      errors: [...this.lastResult.errors]
    };
  }
}

/**
 * 建立生成驗證器。
 */
export function createGenerationValidator(
  board,
  edgeManager,
  options = {}
) {
  return new GenerationValidator(
    board,
    edgeManager,
    options
  );
}

/**
 * 執行完整生成驗證。
 */
export function validateGeneration(
  board,
  edgeManager,
  puzzle,
  solverResult,
  options = {}
) {
  const validator = new GenerationValidator(
    board,
    edgeManager,
    options
  );

  return validator.validate(
    puzzle,
    solverResult
  );
}
