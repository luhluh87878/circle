/**
 * Slitherlink Puzzle Generator
 *
 * 整合：
 * 1. 隨機封閉迴路生成
 * 2. 格子線索計算
 * 3. 隨機移除線索
 * 4. 唯一解搜尋
 * 5. 最終獨立驗證
 *
 * 只有通過全部驗證的題目才會列入成功結果。
 */

import {
  GENERATION_CONFIG,
  SOLVER_CONFIG,
  GENERATOR_STATUS,
  SOLVER_STATUS,
  ERROR_CODE
} from "../config.js";

import { Board } from "../core/board.js";
import { EdgeManager } from "../core/edge-manager.js";

import { LoopGenerator } from "./loop-generator.js";
import { ClueGenerator } from "./clue-generator.js";
import { GenerationValidator } from "./generation-validator.js";

import { SlitherlinkSolver } from "../solver/solver.js";

export class SlitherlinkGenerator {
  constructor(settings = {}, options = {}) {
    this.settings = this.normalizeSettings(settings);

    if (!this.settings.valid) {
      throw new Error(
        `Invalid generation settings: ${this.settings.errors.join(", ")}`
      );
    }

    this.options = {
      maxAttempts:
        options.maxAttempts ??
        GENERATION_CONFIG.MAX_PUZZLE_ATTEMPTS,

      maxLoopAttempts:
        options.maxLoopAttempts ??
        GENERATION_CONFIG.MAX_LOOP_ATTEMPTS,

      maxRemovalAttempts:
        options.maxRemovalAttempts ??
        GENERATION_CONFIG.MAX_CLUE_REMOVAL_ATTEMPTS,

      maxSearchTimeMs:
        options.maxSearchTimeMs ??
        SOLVER_CONFIG.MAX_SEARCH_TIME_MS,

      maxSearchNodes:
        options.maxSearchNodes ??
        SOLVER_CONFIG.MAX_SEARCH_NODES
    };

    this.status = GENERATOR_STATUS.IDLE;

    this.results = [];
    this.errors = [];

    this.cancelled = false;
    this.running = false;

    this.currentAttempt = 0;
    this.totalAttempts = 0;

    this.statistics = this.createStatistics();

    this.currentBoard = null;
    this.currentEdgeManager = null;
    this.currentSolver = null;

    this.listeners = new Set();
    this.lastProgressTime = 0;
  }

  /**
   * 正規化並驗證設定。
   */
  normalizeSettings(settings) {
    const result =
      createGenerationSettings(settings);

    if (!result.valid) {
      return result;
    }

    return result;
  }

  /**
   * 建立統計資料。
   */
  createStatistics() {
    return {
      requestedCount: this.settings.settings.count,

      generatedCount: 0,
      failedCount: 0,

      totalAttempts: 0,
      totalLoopAttempts: 0,

      totalSearchNodes: 0,
      totalUniquenessChecks: 0,

      totalGenerationTimeMs: 0,

      averageClueCount: 0,
      averageLoopLength: 0
    };
  }

  /**
   * 註冊進度監聽器。
   */
  onProgress(callback) {
    if (typeof callback !== "function") {
      throw new TypeError(
        "Progress callback must be a function."
      );
    }

    this.listeners.add(callback);

    return () => {
      this.listeners.delete(callback);
    };
  }

  /**
   * 發送進度事件。
   */
  emitProgress(extra = {}, force = false) {
    const now = Date.now();

    if (
      !force &&
      now - this.lastProgressTime < 200
    ) {
      return;
    }

    this.lastProgressTime = now;

    const progress = {
      status: this.status,

      completed: this.results.length,

      requested: this.settings.settings.count,

      currentAttempt: this.currentAttempt,

      maxAttempts: this.options.maxAttempts,

      totalAttempts: this.totalAttempts,

      ...extra
    };

    for (const listener of this.listeners) {
      try {
        listener(progress);
      } catch {
        // 監聽器錯誤不得中斷生成流程。
      }
    }
  }

  /**
   * 建立棋盤與邊管理器。
   */
  createBoard() {
    const { width, height } =
      this.settings.settings;

    const board = new Board(width, height);

    const edgeManager = new EdgeManager(
      board
    );

    this.currentBoard = board;
    this.currentEdgeManager = edgeManager;

    return {
      board,
      edgeManager
    };
  }

  /**
   * 建立單題專用種子。
   */
  createPuzzleSeed(index) {
    const baseSeed =
      this.settings.settings.seed;

    if (baseSeed === null) {
      return null;
    }

    if (
      this.settings.settings.independentSeedPerPuzzle
    ) {
      return mixSeed(baseSeed, index + 1);
    }

    return baseSeed;
  }

  /**
   * 建立隨機子種子。
   */
  createStageSeeds(baseSeed) {
    if (baseSeed === null) {
      return {
        loopSeed: null,
        clueSeed: null
      };
    }

    return {
      loopSeed: mixSeed(baseSeed, 1),
      clueSeed: mixSeed(baseSeed, 2)
    };
  }

  /**
   * 建立唯一解搜尋器。
   */
  createSolver(board, edgeManager) {
    const solver = new SlitherlinkSolver(
      board,
      edgeManager,
      {
        maxSolutions: 2,

        maxTimeMs:
          this.options.maxSearchTimeMs,

        maxNodes:
          this.options.maxSearchNodes,

        useMRV: true,

        usePropagation: true,

        useConnectivityPruning: true,

        randomizeBranchOrder: false
      }
    );

    this.currentSolver = solver;

    return solver;
  }

  /**
   * 執行唯一解判定。
   */
  async checkUniqueness(
    board,
    edgeManager,
    clues
  ) {
    if (this.cancelled) {
      throw new Error("Generation cancelled.");
    }

    const solver = this.createSolver(
      board,
      edgeManager
    );

    const result = solver.solve({
      width: board.width,
      height: board.height,
      clues
    });

    this.statistics.totalSearchNodes +=
      result.statistics?.nodesVisited ?? 0;

    if (this.cancelled) {
      throw new Error("Generation cancelled.");
    }

    if (result.status === SOLVER_STATUS.UNIQUE) {
      return true;
    }

    if (
      result.status === SOLVER_STATUS.UNSAT ||
      result.status === SOLVER_STATUS.MULTIPLE
    ) {
      return false;
    }

    if (
      result.status === SOLVER_STATUS.INCOMPLETE ||
      result.status === SOLVER_STATUS.CANCELLED
    ) {
      throw new Error(
        "Uniqueness search did not complete."
      );
    }

    throw new Error(
      "Unknown solver result."
    );
  }

  /**
   * 生成單一道題目。
   */
  async generateOne(index) {
    const puzzleStartedAt = Date.now();

    const baseSeed =
      this.createPuzzleSeed(index);

    const stageSeeds =
      this.createStageSeeds(baseSeed);

    const { board, edgeManager } =
      this.createBoard();

    let lastError = null;

    for (
      let attempt = 1;
      attempt <= this.options.maxAttempts;
      attempt++
    ) {
      if (this.cancelled) {
        throw new Error("Generation cancelled.");
      }

      this.currentAttempt = attempt;
      this.totalAttempts++;

      this.emitProgress({
        phase: "GENERATING_LOOP",
        puzzleIndex: index,
        attempt
      });

      edgeManager.reset();

      try {
        /**
         * 第一階段：生成原始封閉迴路。
         */
        this.status =
          GENERATOR_STATUS.GENERATING_LOOP;

        const loopGenerator = new LoopGenerator(
          board,
          edgeManager,
          {
            maxAttempts: this.options.maxLoopAttempts,

            seed:
              stageSeeds.loopSeed === null
                ? null
                : mixSeed(stageSeeds.loopSeed, attempt)
          }
        );

        const loopResult =
          loopGenerator.generate();

        if (!loopResult.success) {
          throw new Error(
            ERROR_CODE.LOOP_GENERATION_FAILED
          );
        }

        this.statistics.totalLoopAttempts +=
          loopResult.statistics.attempts;

        /**
         * 第二階段：計算線索並移除部分線索。
         */
        this.status =
          GENERATOR_STATUS.GENERATING_CLUES;

        const clueGenerator = new ClueGenerator(
          board,
          edgeManager,
          {
            density:
              this.settings.settings.density,

            maxRemovalAttempts:
              this.options.maxRemovalAttempts,

            seed:
              stageSeeds.clueSeed === null
                ? null
                : mixSeed(stageSeeds.clueSeed, attempt)
          }
        );

        const clueResult =
          await clueGenerator.generate({
            isUnique: clues =>
              this.checkUniqueness(
                board,
                edgeManager,
                clues
              )
          });

        this.statistics.totalUniquenessChecks +=
          clueResult.statistics.uniquenessChecks;

        /**
         * 第三階段：最終唯一解確認。
         *
         * 即使線索移除流程已確認唯一解，
         * 仍然重新執行一次獨立搜尋。
         */
        this.status =
          GENERATOR_STATUS.VERIFYING;

        const finalSolver = this.createSolver(
          board,
          edgeManager
        );

        const finalSolverResult =
          finalSolver.solve({
            width: board.width,
            height: board.height,
            clues: clueResult.matrix
          });

        this.statistics.totalSearchNodes +=
          finalSolverResult.statistics?.nodesVisited ?? 0;

        this.statistics.totalUniquenessChecks++;

        if (
          finalSolverResult.status !==
          SOLVER_STATUS.UNIQUE
        ) {
          throw new Error(
            ERROR_CODE.SOLVER_INCOMPLETE
          );
        }

        /**
         * 第四階段：獨立驗證。
         */
        this.status =
          GENERATOR_STATUS.VALIDATING;

        const validator = new GenerationValidator(
          board,
          edgeManager,
          {
            requireUnique: true,
            requireSolutionMatch: true,
            requireCompleteLoop: true
          }
        );

        const validationResult = validator.validate(
          {
            width: board.width,
            height: board.height,
            clues: clueResult.matrix
          },
          finalSolverResult
        );

        if (!validationResult.valid) {
          throw new Error(
            `${ERROR_CODE.VALIDATION_FAILED}: ${validationResult.errors.join(", ")}`
          );
        }

        /**
         * 第五階段：整理並保存題目。
         */
        const elapsedMs =
          Date.now() - puzzleStartedAt;

        const puzzle = {
          id: index + 1,

          width: board.width,
          height: board.height,

          density:
            this.settings.settings.density,

          seed: baseSeed,

          clues: clueResult.matrix.map(
            row => [...row]
          ),

          solution: new Int8Array(
            finalSolverResult.solutions[0]
          ),

          loop: {
            path: [...loopResult.path],
            edges: [...loopResult.edges],
            edgeCount: loopResult.edgeCount
          },

          clueCount: clueResult.actualClues,

          targetClueCount:
            clueResult.targetClues,

          targetReached:
            clueResult.targetReached,

          generatedAt: new Date().toISOString(),

          generationTimeMs: elapsedMs,

          statistics: {
            loop: {
              ...loopResult.statistics
            },

            clues: {
              ...clueResult.statistics
            },

            solver: {
              ...finalSolverResult.statistics
            }
          },

          validation: {
            valid: true,
            checks: validationResult.checks
          }
        };

        return puzzle;
      } catch (error) {
        lastError = error;

        if (this.cancelled) {
          throw new Error("Generation cancelled.");
        }

        if (
          error.message === ERROR_CODE.SOLVER_INCOMPLETE ||
          error.message === ERROR_CODE.VALIDATION_FAILED
        ) {
          // 搜尋不完整或驗證失敗時，整題作廢並重新生成。
        }

        edgeManager.reset();
      }
    }

    throw new Error(
      `${ERROR_CODE.GENERATION_LIMIT}: ${lastError?.message ?? "Unknown error"}`
    );
  }

  /**
   * 生成指定數量的題目。
   */
  async generate() {
    if (this.running) {
      throw new Error(
        "Generation is already running."
      );
    }

    this.running = true;
    this.cancelled = false;

    this.results = [];
    this.errors = [];

    this.currentAttempt = 0;
    this.totalAttempts = 0;

    this.statistics = this.createStatistics();

    const startedAt = Date.now();

    try {
      this.status =
        GENERATOR_STATUS.INITIALIZING;

      this.emitProgress({}, true);

      const requestedCount =
        this.settings.settings.count;

      for (
        let index = 0;
        index < requestedCount;
        index++
      ) {
        if (this.cancelled) {
          break;
        }

        try {
          const puzzle =
            await this.generateOne(index);

          this.results.push(puzzle);

          this.statistics.generatedCount++;

          this.statistics.averageClueCount =
            this.results.reduce(
              (sum, item) => sum + item.clueCount,
              0
            ) / this.results.length;

          this.statistics.averageLoopLength =
            this.results.reduce(
              (sum, item) => sum + item.loop.edgeCount,
              0
            ) / this.results.length;

          this.emitProgress({
            phase: "PUZZLE_COMPLETE",
            puzzleIndex: index,
            puzzle
          }, true);
        } catch (error) {
          this.statistics.failedCount++;

          this.errors.push({
            puzzleIndex: index,
            code: error.message,
            message: error.message
          });

          if (
            this.settings.settings.stopOnFailure
          ) {
            break;
          }
        }
      }

      this.statistics.totalAttempts =
        this.totalAttempts;

      this.statistics.totalGenerationTimeMs =
        Date.now() - startedAt;

      if (this.cancelled) {
        this.status =
          GENERATOR_STATUS.CANCELLED;
      } else if (
        this.results.length === requestedCount
      ) {
        this.status =
          GENERATOR_STATUS.COMPLETE;
      } else if (
        this.results.length > 0 &&
        this.settings.settings.allowPartialResults
      ) {
        this.status =
          GENERATOR_STATUS.COMPLETE;
      } else {
        this.status =
          GENERATOR_STATUS.FAILED;
      }

      this.emitProgress({
        phase: "FINISHED"
      }, true);

      return this.getResult();
    } finally {
      this.running = false;

      this.currentSolver = null;
      this.currentBoard = null;
      this.currentEdgeManager = null;
    }
  }

  /**
   * 取消生成。
   */
  cancel() {
    if (!this.running) {
      return false;
    }

    this.cancelled = true;

    if (this.currentSolver) {
      this.currentSolver.cancel();
    }

    this.emitProgress({
      phase: "CANCELLING"
    }, true);

    return true;
  }

  /**
   * 取得生成結果。
   */
  getResult() {
    return {
      status: this.status,

      requestedCount:
        this.settings.settings.count,

      generatedCount: this.results.length,

      failedCount:
        this.statistics.failedCount,

      complete:
        this.status === GENERATOR_STATUS.COMPLETE,

      cancelled:
        this.status === GENERATOR_STATUS.CANCELLED,

      puzzles: this.results.map(clonePuzzle),

      errors: this.errors.map(error => ({
        ...error
      })),

      statistics: {
        ...this.statistics
      }
    };
  }

  /**
   * 重設生成器。
   */
  reset() {
    if (this.running) {
      this.cancel();
      return false;
    }

    this.status = GENERATOR_STATUS.IDLE;

    this.results = [];
    this.errors = [];

    this.currentAttempt = 0;
    this.totalAttempts = 0;

    this.cancelled = false;

    this.statistics = this.createStatistics();

    return true;
  }
}

/**
 * 複製題目資料，避免外部修改內部結果。
 */
function clonePuzzle(puzzle) {
  return {
    ...puzzle,

    clues: puzzle.clues.map(
      row => [...row]
    ),

    solution: new Int8Array(
      puzzle.solution
    ),

    loop: {
      ...puzzle.loop,
      path: [...puzzle.loop.path],
      edges: [...puzzle.loop.edges]
    },

    statistics: {
      loop: { ...puzzle.statistics.loop },
      clues: { ...puzzle.statistics.clues },
      solver: { ...puzzle.statistics.solver }
    },

    validation: {
      valid: puzzle.validation.valid,
      checks: { ...puzzle.validation.checks }
    }
  };
}

/**
 * 根據基礎種子與索引產生衍生種子。
 */
function mixSeed(seed, index) {
  let value =
    (seed ^ Math.imul(index, 0x9E3779B9)) >>> 0;

  value ^= value >>> 16;
  value = Math.imul(value, 0x85EBCA6B);

  value ^= value >>> 13;
  value = Math.imul(value, 0xC2B2AE35);

  value ^= value >>> 16;

  return (value >>> 0) || 1;
}

/**
 * 建立生成器。
 */
export function createGenerator(
  settings = {},
  options = {}
) {
  return new SlitherlinkGenerator(
    settings,
    options
  );
}

/**
 * 直接生成題目。
 */
export async function generatePuzzles(
  settings = {},
  options = {}
) {
  const generator = new SlitherlinkGenerator(
    settings,
    options
  );

  return generator.generate();
}
