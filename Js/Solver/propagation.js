/**
 * Constraint Propagation
 * Slitherlink Generator
 *
 * 根據格子數字與頂點度數約束，
 * 持續推導可以確定為 ON 或 OFF 的邊。
 */

import { EDGE_CONFIG } from "../config.js";
import { ConstraintManager } from "./constraints.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class Propagation {
  constructor(board, edgeManager, options = {}) {
    if (!board || !edgeManager) {
      throw new TypeError("Board and EdgeManager are required.");
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.constraints = new ConstraintManager(
      board,
      edgeManager
    );

    this.maxIterations =
      options.maxIterations ??
      board.cellCount + board.vertexCount + 1;

    this.statistics = {
      iterations: 0,
      assignedOn: 0,
      assignedOff: 0,
      processedCells: 0,
      processedVertices: 0
    };
  }

  /**
   * 執行完整約束傳播。
   *
   * 回傳：
   * - consistent：目前是否沒有約束衝突
   * - changed：本次是否有新增確定邊
   * - assignments：本次確定的邊
   */
  run() {
    const assignments = [];
    let changed = false;
    let consistent = true;

    this.statistics = {
      iterations: 0,
      assignedOn: 0,
      assignedOff: 0,
      processedCells: 0,
      processedVertices: 0
    };

    for (
      let iteration = 0;
      iteration < this.maxIterations;
      iteration++
    ) {
      this.statistics.iterations++;

      let iterationChanged = false;

      const cellResult = this.propagateCells();

      if (!cellResult.consistent) {
        consistent = false;
        break;
      }

      for (const assignment of cellResult.assignments) {
        assignments.push(assignment);
        iterationChanged = true;
      }

      const vertexResult = this.propagateVertices();

      if (!vertexResult.consistent) {
        consistent = false;
        break;
      }

      for (const assignment of vertexResult.assignments) {
        assignments.push(assignment);
        iterationChanged = true;
      }

      if (!this.constraints.hasContradiction()) {
        if (!iterationChanged) {
          break;
        }
      } else {
        consistent = false;
        break;
      }

      changed ||= iterationChanged;
    }

    return {
      consistent,
      changed,
      assignments,
      statistics: this.getStatistics()
    };
  }

  /**
   * 根據格子數字推導邊狀態。
   */
  propagateCells() {
    const assignments = [];

    for (let cell = 0; cell < this.board.cellCount; cell++) {
      const clue = this.board.getClueByIndex(cell);

      if (clue === -1) {
        continue;
      }

      this.statistics.processedCells++;

      const constraint =
        this.constraints.getCellConstraint(cell);

      if (!constraint.feasible) {
        return {
          consistent: false,
          assignments
        };
      }

      const edges =
        this.constraints.cellEdges[cell];

      if (constraint.onCount === clue) {
        for (const edge of edges) {
          if (this.edgeManager.getState(edge) !== UNKNOWN) {
            continue;
          }

          if (!this.assign(edge, OFF)) {
            return {
              consistent: false,
              assignments
            };
          }

          assignments.push({
            edge,
            state: OFF,
            reason: "cell-clue-satisfied",
            source: cell
          });
        }
      } else if (
        constraint.onCount + constraint.unknownCount === clue
      ) {
        for (const edge of edges) {
          if (this.edgeManager.getState(edge) !== UNKNOWN) {
            continue;
          }

          if (!this.assign(edge, ON)) {
            return {
              consistent: false,
              assignments
            };
          }

          assignments.push({
            edge,
            state: ON,
            reason: "cell-all-unknown-required",
            source: cell
          });
        }
      }
    }

    return {
      consistent: true,
      assignments
    };
  }

  /**
   * 根據頂點度數推導邊狀態。
   */
  propagateVertices() {
    const assignments = [];

    for (let vertex = 0; vertex < this.board.vertexCount; vertex++) {
      this.statistics.processedVertices++;

      const constraint =
        this.constraints.getVertexConstraint(vertex);

      if (!constraint.feasible) {
        return {
          consistent: false,
          assignments
        };
      }

      const edges =
        this.constraints.vertexEdges[vertex];

      if (constraint.onCount === 2) {
        for (const edge of edges) {
          if (this.edgeManager.getState(edge) !== UNKNOWN) {
            continue;
          }

          if (!this.assign(edge, OFF)) {
            return {
              consistent: false,
              assignments
            };
          }

          assignments.push({
            edge,
            state: OFF,
            reason: "vertex-degree-reached-two",
            source: vertex
          });
        }
      } else if (
        constraint.onCount === 1 &&
        constraint.unknownCount === 1
      ) {
        for (const edge of edges) {
          if (this.edgeManager.getState(edge) !== UNKNOWN) {
            continue;
          }

          if (!this.assign(edge, ON)) {
            return {
              consistent: false,
              assignments
            };
          }

          assignments.push({
            edge,
            state: ON,
            reason: "vertex-degree-required",
            source: vertex
          });
        }
      }
    }

    return {
      consistent: true,
      assignments
    };
  }

  /**
   * 嘗試設定邊狀態。
   *
   * 設定前先確認所有相鄰約束仍然可行。
   */
  assign(edgeIndex, state) {
    const current =
      this.edgeManager.getState(edgeIndex);

    if (current === state) {
      return true;
    }

    if (current !== UNKNOWN) {
      return false;
    }

    if (state === ON) {
      if (!this.constraints.canSetOn(edgeIndex)) {
        return false;
      }
    } else if (state === OFF) {
      if (!this.constraints.canSetOff(edgeIndex)) {
        return false;
      }
    } else {
      throw new RangeError("Propagation can only assign ON or OFF.");
    }

    this.edgeManager.setState(edgeIndex, state);

    if (state === ON) {
      this.statistics.assignedOn++;
    } else {
      this.statistics.assignedOff++;
    }

    return true;
  }

  /**
   * 將目前推導結果回復到指定狀態。
   */
  undo(assignments) {
    if (!Array.isArray(assignments)) {
      throw new TypeError("Assignments must be an array.");
    }

    for (let i = assignments.length - 1; i >= 0; i--) {
      const assignment = assignments[i];

      if (
        !assignment ||
        !Number.isInteger(assignment.edge)
      ) {
        throw new TypeError("Invalid assignment.");
      }

      this.edgeManager.setState(
        assignment.edge,
        UNKNOWN
      );
    }

    return true;
  }

  /**
   * 建立目前邊狀態快照。
   */
  snapshot() {
    return new Int8Array(this.edgeManager.states);
  }

  /**
   * 還原邊狀態快照。
   */
  restore(snapshot) {
    this.edgeManager.loadStates(snapshot);
    return this;
  }

  /**
   * 重設統計資料。
   */
  resetStatistics() {
    this.statistics = {
      iterations: 0,
      assignedOn: 0,
      assignedOff: 0,
      processedCells: 0,
      processedVertices: 0
    };
  }

  /**
   * 取得傳播統計資料。
   */
  getStatistics() {
    return {
      ...this.statistics,
      totalAssignments:
        this.statistics.assignedOn +
        this.statistics.assignedOff
    };
  }
}

/**
 * 建立約束傳播器。
 */
export function createPropagation(board, edgeManager, options = {}) {
  return new Propagation(
    board,
    edgeManager,
    options
  );
}

/**
 * 執行一次完整約束傳播。
 */
export function propagate(board, edgeManager, options = {}) {
  const propagation = new Propagation(
    board,
    edgeManager,
    options
  );

  return propagation.run();
}
