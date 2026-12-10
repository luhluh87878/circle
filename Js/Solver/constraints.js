/**
 * Constraint Utilities
 * Slitherlink Generator
 *
 * 管理數迴 Solver 使用的格子與頂點約束。
 *
 * 負責：
 * 1. 格子數字約束。
 * 2. 頂點度數約束。
 * 3. UNKNOWN 邊的可行狀態判斷。
 * 4. 約束衝突檢查。
 */

import { EDGE_CONFIG } from "../config.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class ConstraintManager {
  constructor(board, edgeManager) {
    if (!board || !edgeManager) {
      throw new TypeError("Board and EdgeManager are required.");
    }

    if (
      board.width !== edgeManager.width ||
      board.height !== edgeManager.height
    ) {
      throw new RangeError("Board and EdgeManager dimensions do not match.");
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.width = board.width;
    this.height = board.height;

    this.cellCount = board.cellCount;
    this.vertexCount = board.vertexCount;
    this.edgeCount = edgeManager.edgeCount;

    this.cellEdges = new Array(this.cellCount);
    this.vertexEdges = new Array(this.vertexCount);

    this.initializeTopology();
  }

  /**
   * 預先建立格子與頂點對應的邊索引。
   */
  initializeTopology() {
    for (let cell = 0; cell < this.cellCount; cell++) {
      const { x, y } = this.board.cellCoordinates(cell);

      this.cellEdges[cell] =
        this.edgeManager.getCellEdges(x, y);
    }

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      const { x, y } = this.board.vertexCoordinates(vertex);

      this.vertexEdges[vertex] =
        this.edgeManager.getVertexEdges(x, y)
          .filter(edge => edge !== -1);
    }
  }

  /**
   * 取得格子的線索約束狀態。
   */
  getCellConstraint(cellIndex) {
    this.assertCellIndex(cellIndex);

    const clue = this.board.getClueByIndex(cellIndex);
    const edges = this.cellEdges[cellIndex];

    let onCount = 0;
    let offCount = 0;
    let unknownCount = 0;

    for (const edge of edges) {
      const state = this.edgeManager.getState(edge);

      if (state === ON) {
        onCount++;
      } else if (state === OFF) {
        offCount++;
      } else {
        unknownCount++;
      }
    }

    return {
      cellIndex,
      clue,
      onCount,
      offCount,
      unknownCount,
      required: clue,
      remaining: clue === -1 ? null : clue - onCount,
      satisfied: clue === -1 || onCount === clue,
      feasible:
        clue === -1 ||
        (
          onCount <= clue &&
          onCount + unknownCount >= clue
        )
    };
  }

  /**
   * 取得頂點度數約束狀態。
   */
  getVertexConstraint(vertexIndex) {
    this.assertVertexIndex(vertexIndex);

    const edges = this.vertexEdges[vertexIndex];

    let onCount = 0;
    let offCount = 0;
    let unknownCount = 0;

    for (const edge of edges) {
      const state = this.edgeManager.getState(edge);

      if (state === ON) {
        onCount++;
      } else if (state === OFF) {
        offCount++;
      } else {
        unknownCount++;
      }
    }

    return {
      vertexIndex,
      onCount,
      offCount,
      unknownCount,
      feasible:
        this.isVertexDegreeFeasible(onCount, unknownCount),
      requiredAdditional:
        this.getVertexRequiredAdditional(onCount, unknownCount)
    };
  }

  /**
   * 判斷頂點目前是否仍存在合法度數。
   *
   * 最終度數只能是 0 或 2。
   */
  isVertexDegreeFeasible(onCount, unknownCount) {
    return (
      (onCount === 0 && unknownCount >= 0) ||
      (onCount === 2 && unknownCount >= 0) ||
      (onCount === 1 && unknownCount >= 1)
    );
  }

  /**
   * 取得頂點需要再選取多少條邊。
   *
   * 回傳：
   * - 0：目前 ON 邊數已達合法度數。
   * - 1：還需要一條 ON 邊。
   * - -1：目前無法判定或已經不合法。
   */
  getVertexRequiredAdditional(onCount, unknownCount) {
    if (onCount === 0) {
      return unknownCount === 0 ? 0 : -1;
    }

    if (onCount === 1) {
      return 1;
    }

    if (onCount === 2) {
      return 0;
    }

    return -1;
  }

  /**
   * 判斷單一格子約束是否已經衝突。
   */
  isCellContradiction(cellIndex) {
    const constraint = this.getCellConstraint(cellIndex);

    if (constraint.clue === -1) {
      return false;
    }

    return !constraint.feasible;
  }

  /**
   * 判斷單一頂點約束是否已經衝突。
   */
  isVertexContradiction(vertexIndex) {
    const constraint = this.getVertexConstraint(vertexIndex);

    return !constraint.feasible;
  }

  /**
   * 判斷整個棋盤是否存在局部約束衝突。
   */
  hasContradiction() {
    for (let cell = 0; cell < this.cellCount; cell++) {
      if (this.isCellContradiction(cell)) {
        return true;
      }
    }

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      if (this.isVertexContradiction(vertex)) {
        return true;
      }
    }

    return false;
  }

  /**
   * 取得所有違反約束的格子。
   */
  getContradictoryCells() {
    const result = [];

    for (let cell = 0; cell < this.cellCount; cell++) {
      const constraint = this.getCellConstraint(cell);

      if (!constraint.feasible) {
        const coordinates = this.board.cellCoordinates(cell);

        result.push({
          ...constraint,
          ...coordinates
        });
      }
    }

    return result;
  }

  /**
   * 取得所有違反約束的頂點。
   */
  getContradictoryVertices() {
    const result = [];

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      const constraint = this.getVertexConstraint(vertex);

      if (!constraint.feasible) {
        const coordinates =
          this.board.vertexCoordinates(vertex);

        result.push({
          ...constraint,
          ...coordinates
        });
      }
    }

    return result;
  }

  /**
   * 取得指定邊周圍受影響的約束。
   */
  getAffectedConstraints(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    const cells =
      this.getEdgeAdjacentCells(edgeIndex);

    const vertices =
      this.edgeManager.getEdgeVertices(edgeIndex);

    return {
      cells: cells.filter(index => index !== -1),
      vertices
    };
  }

  /**
   * 取得指定邊相鄰的格子。
   */
  getEdgeAdjacentCells(edgeIndex) {
    const coordinates =
      this.edgeManager.getEdgeCoordinates(edgeIndex);

    if (coordinates.type === "horizontal") {
      const { x, y } = coordinates;

      return [
        y > 0
          ? this.board.cellIndex(x, y - 1)
          : -1,

        y < this.height
          ? this.board.cellIndex(x, y)
          : -1
      ];
    }

    const { x, y } = coordinates;

    return [
      x > 0
        ? this.board.cellIndex(x - 1, y)
        : -1,

      x < this.width
        ? this.board.cellIndex(x, y)
        : -1
    ];
  }

  /**
   * 取得指定邊對應的所有相鄰約束索引。
   */
  getAffectedConstraintIndices(edgeIndex) {
    const affected =
      this.getAffectedConstraints(edgeIndex);

    return {
      cells: affected.cells,
      vertices: affected.vertices
    };
  }

  /**
   * 判斷指定邊能否設定為 ON。
   */
  canSetOn(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    const currentState =
      this.edgeManager.getState(edgeIndex);

    if (currentState === ON) {
      return true;
    }

    if (currentState === OFF) {
      return false;
    }

    const affected =
      this.getAffectedConstraints(edgeIndex);

    for (const cell of affected.cells) {
      const clue = this.board.getClueByIndex(cell);

      if (clue === -1) {
        continue;
      }

      const constraint = this.getCellConstraint(cell);

      if (constraint.onCount + 1 > clue) {
        return false;
      }
    }

    for (const vertex of affected.vertices) {
      const constraint = this.getVertexConstraint(vertex);

      if (constraint.onCount >= 2) {
        return false;
      }

      if (
        constraint.onCount === 1 &&
        constraint.unknownCount === 1
      ) {
        continue;
      }
    }

    return true;
  }

  /**
   * 判斷指定邊能否設定為 OFF。
   */
  canSetOff(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    const currentState =
      this.edgeManager.getState(edgeIndex);

    if (currentState === OFF) {
      return true;
    }

    if (currentState === ON) {
      return false;
    }

    const affected =
      this.getAffectedConstraints(edgeIndex);

    for (const cell of affected.cells) {
      const clue = this.board.getClueByIndex(cell);

      if (clue === -1) {
        continue;
      }

      const constraint = this.getCellConstraint(cell);

      if (
        constraint.onCount +
        constraint.unknownCount -
        1 <
        clue
      ) {
        return false;
      }
    }

    for (const vertex of affected.vertices) {
      const constraint = this.getVertexConstraint(vertex);

      if (
        constraint.onCount === 1 &&
        constraint.unknownCount === 1
      ) {
        return false;
      }
    }

    return true;
  }

  /**
   * 取得所有線索格子中尚未確定的邊數量。
   */
  getUnresolvedClueEdgeCount() {
    let count = 0;

    for (let cell = 0; cell < this.cellCount; cell++) {
      if (this.board.getClueByIndex(cell) === -1) {
        continue;
      }

      count += this.getCellConstraint(cell).unknownCount;
    }

    return count;
  }

  /**
   * 取得所有尚未確定的邊。
   */
  getUnknownEdges() {
    return this.edgeManager.getUnknownEdges();
  }

  /**
   * 取得所有目前可以設定為 ON 的邊。
   */
  getPossibleOnEdges() {
    const result = [];

    for (let edge = 0; edge < this.edgeCount; edge++) {
      if (
        this.edgeManager.getState(edge) === UNKNOWN &&
        this.canSetOn(edge)
      ) {
        result.push(edge);
      }
    }

    return result;
  }

  /**
   * 取得所有目前可以設定為 OFF 的邊。
   */
  getPossibleOffEdges() {
    const result = [];

    for (let edge = 0; edge < this.edgeCount; edge++) {
      if (
        this.edgeManager.getState(edge) === UNKNOWN &&
        this.canSetOff(edge)
      ) {
        result.push(edge);
      }
    }

    return result;
  }

  /**
   * 取得目前所有格子與頂點約束的摘要。
   */
  getSummary() {
    let checkedClues = 0;
    let feasibleClues = 0;
    let checkedVertices = 0;
    let feasibleVertices = 0;

    for (let cell = 0; cell < this.cellCount; cell++) {
      if (this.board.getClueByIndex(cell) === -1) {
        continue;
      }

      checkedClues++;

      if (this.getCellConstraint(cell).feasible) {
        feasibleClues++;
      }
    }

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      checkedVertices++;

      if (this.getVertexConstraint(vertex).feasible) {
        feasibleVertices++;
      }
    }

    return {
      checkedClues,
      feasibleClues,
      checkedVertices,
      feasibleVertices,
      hasContradiction:
        checkedClues !== feasibleClues ||
        checkedVertices !== feasibleVertices
    };
  }

  /**
   * 驗證格子索引。
   */
  assertCellIndex(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.cellCount
    ) {
      throw new RangeError("Invalid cell index.");
    }
  }

  /**
   * 驗證頂點索引。
   */
  assertVertexIndex(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }
  }

  /**
   * 驗證邊索引。
   */
  assertEdgeIndex(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.edgeCount
    ) {
      throw new RangeError("Invalid edge index.");
    }
  }
}

/**
 * 建立約束管理器。
 */
export function createConstraintManager(board, edgeManager) {
  return new ConstraintManager(board, edgeManager);
}
