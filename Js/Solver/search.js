/**
 * Depth-First Search
 * Slitherlink Generator
 *
 * 使用 DFS 搜尋完整解答。
 * 每個搜尋節點依序執行：
 * 1. 約束傳播
 * 2. 連通性剪枝
 * 3. 完整解答檢查
 * 4. MRV 分支選擇
 * 5. 遞迴搜尋與狀態回復
 */

import {
  EDGE_CONFIG,
  SOLVER_CONFIG,
  SOLVER_STATUS
} from "../config.js";

import { Propagation } from "./propagation.js";
import { ConnectivityChecker } from "./connectivity.js";
import { ConstraintManager } from "./constraints.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class DepthFirstSearch {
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

    this.propagation = new Propagation(
      board,
      edgeManager
    );

    this.connectivity = new ConnectivityChecker(
      board,
      edgeManager
    );

    this.constraints = new ConstraintManager(
      board,
      edgeManager
    );

    this.solutions = [];

    this.status = SOLVER_STATUS.INCOMPLETE;

    this.statistics = {
      nodesVisited: 0,
      branchesCreated: 0,
      contradictions: 0,
      connectivityPrunes: 0,
      completedSolutions: 0,
      propagationCalls: 0,
      maxDepth: 0,
      elapsedMs: 0
    };

    this.startedAt = 0;
    this.deadline = 0;
    this.stopReason = null;
    this.cancelled = false;
  }

  /**
   * 開始搜尋。
   *
   * 初始狀態會被保存，搜尋結束後恢復。
   */
  solve() {
    this.reset();

    const initialState = this.snapshot();

    this.startedAt = Date.now();
    this.deadline =
      this.startedAt + this.options.maxTimeMs;

    try {
      this.search(0);

      if (this.cancelled) {
        this.status = SOLVER_STATUS.CANCELLED;
      } else if (this.stopReason) {
        this.status = SOLVER_STATUS.INCOMPLETE;
      } else if (this.solutions.length === 0) {
        this.status = SOLVER_STATUS.UNSAT;
      } else if (
        this.solutions.length >= 2
      ) {
        this.status = SOLVER_STATUS.MULTIPLE;
      } else {
        this.status = SOLVER_STATUS.UNIQUE;
      }
    } finally {
      this.restore(initialState);

      this.statistics.elapsedMs =
        Date.now() - this.startedAt;

      this.statistics.completedSolutions =
        this.solutions.length;
    }

    return this.getResult();
  }

  /**
   * DFS 遞迴搜尋。
   */
  search(depth) {
    if (this.shouldStop()) {
      return;
    }

    this.statistics.nodesVisited++;

    this.statistics.maxDepth = Math.max(
      this.statistics.maxDepth,
      depth
    );

    let propagationAssignments = [];

    if (this.options.usePropagation) {
      this.statistics.propagationCalls++;

      const result = this.propagation.run();

      if (!result.consistent) {
        this.statistics.contradictions++;
        return;
      }

      propagationAssignments = result.assignments;
    }

    if (this.shouldStop()) {
      return;
    }

    if (this.options.useConnectivityPruning) {
      const connectivityResult =
        this.connectivity.checkPartial();

      if (!connectivityResult.valid) {
        this.statistics.connectivityPrunes++;
        return;
      }
    }

    if (this.isComplete()) {
      this.recordSolution();
      return;
    }

    const edge = this.selectBranchEdge();

    if (edge === -1) {
      this.statistics.contradictions++;
      return;
    }

    const branchStates = this.getBranchOrder(edge);

    for (const state of branchStates) {
      if (this.shouldStop()) {
        break;
      }

      const branchSnapshot = this.snapshot();

      this.statistics.branchesCreated++;

      const assigned = this.assign(edge, state);

      if (assigned) {
        this.search(depth + 1);
      } else {
        this.statistics.contradictions++;
      }

      this.restore(branchSnapshot);
    }
  }

  /**
   * 選擇下一條要分支的 UNKNOWN 邊。
   *
   * MRV：
   * 優先選擇受限程度較高的邊，
   * 讓搜尋盡早遇到衝突或確定方向。
   */
  selectBranchEdge() {
    const unknownEdges =
      this.edgeManager.getUnknownEdges();

    if (unknownEdges.length === 0) {
      return -1;
    }

    if (!this.options.useMRV) {
      return unknownEdges[0];
    }

    let bestEdge = -1;
    let bestScore = -Infinity;

    for (const edge of unknownEdges) {
      const score = this.getEdgePriority(edge);

      if (score > bestScore) {
        bestScore = score;
        bestEdge = edge;
      }
    }

    return bestEdge;
  }

  /**
   * 計算邊的分支優先級。
   *
   * 分數越高，代表周圍約束越緊。
   */
  getEdgePriority(edge) {
    const [a, b] =
      this.edgeManager.getEdgeVertices(edge);

    let score = 0;

    const vertexEdgesA =
      this.edgeManager.getVertexEdgesByIndex
        ? this.edgeManager.getVertexEdgesByIndex(a)
        : this.getVertexEdges(a);

    const vertexEdgesB =
      this.edgeManager.getVertexEdgesByIndex
        ? this.edgeManager.getVertexEdgesByIndex(b)
        : this.getVertexEdges(b);

    score += this.getVertexTightness(vertexEdgesA);
    score += this.getVertexTightness(vertexEdgesB);

    const adjacentCells =
      this.getAdjacentCells(edge);

    for (const cell of adjacentCells) {
      const clue = this.board.getClueByIndex(cell);

      if (clue === -1) {
        continue;
      }

      const constraint =
        this.constraints.getCellConstraint(cell);

      const unknownCount =
        constraint.unknownCount;

      score += 1 / (unknownCount + 1);

      if (
        constraint.onCount === 0 ||
        constraint.onCount + unknownCount === clue
      ) {
        score += 2;
      }
    }

    return score;
  }

  /**
   * 取得頂點相鄰邊。
   */
  getVertexEdges(vertex) {
    const coordinates =
      this.board.vertexCoordinates(vertex);

    return this.edgeManager.getVertexEdges(
      coordinates.x,
      coordinates.y
    );
  }

  /**
   * 計算頂點約束的緊密程度。
   */
  getVertexTightness(edges) {
    let onCount = 0;
    let unknownCount = 0;

    for (const edge of edges) {
      const state =
        this.edgeManager.getState(edge);

      if (state === ON) {
        onCount++;
      } else if (state === UNKNOWN) {
        unknownCount++;
      }
    }

    if (onCount > 2 || onCount + unknownCount < 2) {
      return 100;
    }

    if (unknownCount === 0) {
      return 0;
    }

    return 2 / unknownCount;
  }

  /**
   * 取得一條邊相鄰的格子索引。
   */
  getAdjacentCells(edge) {
    const coordinates =
      this.edgeManager.getEdgeCoordinates(edge);

    const x = coordinates.x;
    const y = coordinates.y;

    const result = [];

    if (coordinates.orientation === "horizontal") {
      if (y > 0) {
        result.push(
          (y - 1) * this.board.width + x
        );
      }

      if (y < this.board.height) {
        result.push(
          y * this.board.width + x
        );
      }
    } else if (coordinates.orientation === "vertical") {
      if (x > 0) {
        result.push(
          y * this.board.width + x - 1
        );
      }

      if (x < this.board.width) {
        result.push(
          y * this.board.width + x
        );
      }
    }

    return result;
  }

  /**
   * 決定分支順序。
   */
  getBranchOrder(edge) {
    const states = [ON, OFF];

    if (this.options.randomizeBranchOrder) {
      if (Math.random() < 0.5) {
        states.reverse();
      }
    }

    return states;
  }

  /**
   * 設定分支邊。
   */
  assign(edge, state) {
    const current =
      this.edgeManager.getState(edge);

    if (current !== UNKNOWN) {
      return false;
    }

    if (state === ON) {
      if (!this.constraints.canSetOn(edge)) {
        return false;
      }
    } else if (state === OFF) {
      if (!this.constraints.canSetOff(edge)) {
        return false;
      }
    } else {
      return false;
    }

    this.edgeManager.setState(edge, state);

    return true;
  }

  /**
   * 判斷是否所有邊都已確定。
   */
  isComplete() {
    return this.edgeManager.getUnknownEdges().length === 0;
  }

  /**
   * 記錄完整解答。
   */
  recordSolution() {
    const result = this.connectivity.checkComplete();

    if (!result.valid) {
      this.statistics.contradictions++;
      return;
    }

    const solution = new Int8Array(
      this.edgeManager.states
    );

    this.solutions.push(solution);
  }

  /**
   * 判斷搜尋是否應停止。
   */
  shouldStop() {
    if (this.cancelled) {
      return true;
    }

    if (this.stopReason) {
      return true;
    }

    if (
      this.solutions.length >=
      this.options.maxSolutions
    ) {
      return true;
    }

    if (
      this.statistics.nodesVisited >=
      this.options.maxNodes
    ) {
      this.stopReason = "NODE_LIMIT";
      return true;
    }

    if (Date.now() >= this.deadline) {
      this.stopReason = "TIME_LIMIT";
      return true;
    }

    return false;
  }

  /**
   * 外部取消搜尋。
   */
  cancel() {
    this.cancelled = true;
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
   * 重設搜尋狀態。
   */
  reset() {
    this.solutions = [];
    this.status = SOLVER_STATUS.INCOMPLETE;

    this.statistics = {
      nodesVisited: 0,
      branchesCreated: 0,
      contradictions: 0,
      connectivityPrunes: 0,
      completedSolutions: 0,
      propagationCalls: 0,
      maxDepth: 0,
      elapsedMs: 0
    };

    this.stopReason = null;
    this.cancelled = false;
    this.startedAt = 0;
    this.deadline = 0;
  }

  /**
   * 取得搜尋結果。
   */
  getResult() {
    return {
      status: this.status,
      solutions: this.solutions.map(
        solution => new Int8Array(solution)
      ),
      solutionCount: this.solutions.length,
      complete:
        this.status !== SOLVER_STATUS.INCOMPLETE &&
        this.status !== SOLVER_STATUS.CANCELLED,
      stopReason: this.stopReason,
      statistics: {
        ...this.statistics
      }
    };
  }
}

/**
 * 建立 DFS 搜尋器。
 */
export function createSearch(
  board,
  edgeManager,
  options = {}
) {
  return new DepthFirstSearch(
    board,
    edgeManager,
    options
  );
}

/**
 * 執行一次 DFS 搜尋。
 */
export function search(
  board,
  edgeManager,
  options = {}
) {
  return new DepthFirstSearch(
    board,
    edgeManager,
    options
  ).solve();
}
