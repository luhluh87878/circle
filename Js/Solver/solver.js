/**
 * Slitherlink Solver
 *
 * 整合約束傳播、DFS 搜尋與獨立解答驗證。
 *
 * 搜尋最多保留兩組解答：
 * - 0 組：無解
 * - 1 組且搜尋完整：唯一解
 * - 2 組：多解
 * - 搜尋未完成：不能判定唯一解
 */

import {
  EDGE_CONFIG,
  SOLVER_CONFIG,
  SOLVER_STATUS
} from "../config.js";

import { DepthFirstSearch } from "./search.js";
import { SolutionValidator } from "./validator.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class SlitherlinkSolver {
  constructor(board, edgeManager, options = {}) {
    if (!board || !edgeManager) {
      throw new TypeError("Board and EdgeManager are required.");
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.options = {
      maxSolutions:
        options.maxSolutions ??
        SOLVER_CONFIG.MAX_SOLUTIONS,

      maxTimeMs:
        options.maxTimeMs ??
        SOLVER_CONFIG.MAX_SEARCH_TIME_MS,

      maxNodes:
        options.maxNodes ??
        SOLVER_CONFIG.MAX_SEARCH_NODES,

      useMRV:
        options.useMRV ??
        SOLVER_CONFIG.USE_MRV,

      randomizeBranchOrder:
        options.randomizeBranchOrder ??
        SOLVER_CONFIG.RANDOMIZE_BRANCH_ORDER,

      useConnectivityPruning:
        options.useConnectivityPruning ??
        SOLVER_CONFIG.USE_CONNECTIVITY_PRUNING,

      usePropagation:
        options.usePropagation ??
        SOLVER_CONFIG.USE_PROPAGATION
    };

    this.validator = new SolutionValidator(
      board,
      edgeManager
    );

    this.searcher = null;

    this.lastResult = null;
    this.cancelled = false;
    this.solving = false;
  }

  /**
   * 執行求解。
   *
   * puzzle 可省略；若提供，會先載入題目線索。
   */
  solve(puzzle = null) {
    if (this.solving) {
      throw new Error("Solver is already running.");
    }

    this.solving = true;
    this.cancelled = false;

    const initialState = this.snapshot();

    try {
      if (puzzle !== null) {
        this.loadPuzzle(puzzle);
      }

      const searcher = new DepthFirstSearch(
        this.board,
        this.edgeManager,
        this.options
      );

      this.searcher = searcher;

      const searchResult = searcher.solve();

      const verifiedSolutions = [];
      const validationErrors = [];

      for (const solution of searchResult.solutions) {
        const validation = this.validateSolution(solution);

        if (validation.valid) {
          verifiedSolutions.push(
            new Int8Array(solution)
          );
        } else {
          validationErrors.push({
            solutionIndex: verifiedSolutions.length,
            errors: validation.errors
          });
        }
      }

      let status = searchResult.status;

      if (validationErrors.length > 0) {
        status = SOLVER_STATUS.INCOMPLETE;
      } else if (
        status === SOLVER_STATUS.UNIQUE &&
        verifiedSolutions.length !== 1
      ) {
        status = SOLVER_STATUS.INCOMPLETE;
      } else if (
        status === SOLVER_STATUS.MULTIPLE &&
        verifiedSolutions.length < 2
      ) {
        status = SOLVER_STATUS.INCOMPLETE;
      }

      this.lastResult = {
        status,
        solutions: verifiedSolutions,
        solutionCount: verifiedSolutions.length,

        unique:
          status === SOLVER_STATUS.UNIQUE &&
          verifiedSolutions.length === 1,

        complete:
          status === SOLVER_STATUS.UNSAT ||
          status === SOLVER_STATUS.UNIQUE ||
          status === SOLVER_STATUS.MULTIPLE,

        stopReason: searchResult.stopReason,

        validationErrors,

        statistics: {
          ...searchResult.statistics
        }
      };

      return this.getResult();
    } finally {
      this.restore(initialState);
      this.solving = false;
      this.searcher = null;
    }
  }

  /**
   * 載入題目線索。
   *
   * 支援：
   * - 數字二維陣列
   * - { width, height, clues }
   *
   * clues 可以是二維陣列或一維陣列。
   */
  loadPuzzle(puzzle) {
    if (!puzzle || typeof puzzle !== "object") {
      throw new TypeError("Invalid puzzle.");
    }

    const width = puzzle.width ?? this.board.width;
    const height = puzzle.height ?? this.board.height;

    if (
      width !== this.board.width ||
      height !== this.board.height
    ) {
      throw new RangeError(
        "Puzzle dimensions do not match the board."
      );
    }

    const clues = Array.isArray(puzzle)
      ? puzzle
      : puzzle.clues;

    if (!Array.isArray(clues)) {
      throw new TypeError("Puzzle clues are required.");
    }

    let flatClues;

    if (
      clues.length === height &&
      Array.isArray(clues[0])
    ) {
      if (
        clues.some(
          row => !Array.isArray(row) || row.length !== width
        )
      ) {
        throw new RangeError("Invalid clue matrix dimensions.");
      }

      flatClues = clues.flat();
    } else {
      if (clues.length !== width * height) {
        throw new RangeError("Invalid clue array length.");
      }

      flatClues = clues;
    }

    for (let i = 0; i < flatClues.length; i++) {
      const clue = flatClues[i];

      if (
        clue !== null &&
        clue !== undefined &&
        (
          !Number.isInteger(clue) ||
          clue < 0 ||
          clue > 4
        )
      ) {
        throw new RangeError(`Invalid clue at index ${i}.`);
      }

      this.board.setClueByIndex(
        i,
        clue === null || clue === undefined
          ? -1
          : clue
      );
    }

    this.edgeManager.reset();

    return this;
  }

  /**
   * 驗證一組完整解答。
   */
  validateSolution(solution) {
    if (
      !(solution instanceof Int8Array) &&
      !Array.isArray(solution)
    ) {
      return {
        valid: false,
        errors: ["INVALID_SOLUTION_FORMAT"]
      };
    }

    if (solution.length !== this.edgeManager.edgeCount) {
      return {
        valid: false,
        errors: ["INVALID_SOLUTION_LENGTH"]
      };
    }

    for (let i = 0; i < solution.length; i++) {
      if (solution[i] !== ON && solution[i] !== OFF) {
        return {
          valid: false,
          errors: ["UNKNOWN_OR_INVALID_EDGE_STATE"]
        };
      }
    }

    return this.validator.validate(
      this.createPuzzleData(),
      solution
    );
  }

  /**
   * 建立標準題目資料。
   */
  createPuzzleData() {
    const clues = [];

    for (let y = 0; y < this.board.height; y++) {
      const row = [];

      for (let x = 0; x < this.board.width; x++) {
        row.push(this.board.getClue(x, y));
      }

      clues.push(row);
    }

    return {
      width: this.board.width,
      height: this.board.height,
      clues
    };
  }

  /**
   * 保存目前邊狀態。
   */
  snapshot() {
    return new Int8Array(
      this.edgeManager.states
    );
  }

  /**
   * 還原邊狀態。
   */
  restore(snapshot) {
    this.edgeManager.loadStates(snapshot);
  }

  /**
   * 取消搜尋。
   */
  cancel() {
    this.cancelled = true;

    if (this.searcher) {
      this.searcher.cancel();
    }
  }

  /**
   * 取得最近一次求解結果。
   */
  getResult() {
    if (!this.lastResult) {
      return {
        status: SOLVER_STATUS.INCOMPLETE,
        solutions: [],
        solutionCount: 0,
        unique: false,
        complete: false,
        stopReason: null,
        validationErrors: [],
        statistics: null
      };
    }

    return {
      ...this.lastResult,
      solutions: this.lastResult.solutions.map(
        solution => new Int8Array(solution)
      ),
      statistics: this.lastResult.statistics
        ? { ...this.lastResult.statistics }
        : null
    };
  }

  /**
   * 重設求解器。
   */
  reset() {
    if (this.solving) {
      this.cancel();
      return;
    }

    this.lastResult = null;
    this.cancelled = false;
    this.searcher = null;
  }
}

/**
 * 建立求解器。
 */
export function createSolver(
  board,
  edgeManager,
  options = {}
) {
  return new SlitherlinkSolver(
    board,
    edgeManager,
    options
  );
}

/**
 * 直接求解。
 */
export function solve(
  board,
  edgeManager,
  puzzle = null,
  options = {}
) {
  const solver = new SlitherlinkSolver(
    board,
    edgeManager,
    options
  );

  return solver.solve(puzzle);
}

/**
 * 只判斷題目是否具有唯一解。
 */
export function checkUniqueness(
  board,
  edgeManager,
  puzzle,
  options = {}
) {
  const result = solve(
    board,
    edgeManager,
    puzzle,
    {
      ...options,
      maxSolutions: 2
    }
  );

  return {
    status: result.status,
    unique: result.unique,
    solutionCount: result.solutionCount,
    complete: result.complete,
    stopReason: result.stopReason
  };
}
