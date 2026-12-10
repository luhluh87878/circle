/**
 * Topology Utilities
 * Slitherlink Generator
 *
 * 管理棋盤的頂點、邊與格子之間的拓樸關係，
 * 並提供封閉迴路的連通性分析。
 */

import { EDGE_CONFIG } from "../config.js";

export class Topology {
  constructor(board, edgeManager) {
    if (!board || !edgeManager) {
      throw new TypeError("Board and EdgeManager are required.");
    }

    if (
      edgeManager.width !== board.width ||
      edgeManager.height !== board.height
    ) {
      throw new RangeError("Board and EdgeManager dimensions do not match.");
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.width = board.width;
    this.height = board.height;

    this.vertexCount = board.vertexCount;
    this.edgeCount = edgeManager.edgeCount;
    this.cellCount = board.cellCount;

    this.degreeCache = new Int8Array(this.vertexCount);
    this.componentCache = null;
  }

  /**
   * 取得頂點的相鄰邊。
   */
  getVertexEdges(vertexIndex) {
    const { x, y } = this.board.vertexCoordinates(vertexIndex);

    return this.edgeManager.getVertexEdges(x, y)
      .filter(edgeIndex => edgeIndex !== -1);
  }

  /**
   * 取得頂點的相鄰頂點。
   */
  getVertexNeighbors(vertexIndex, selectedOnly = false) {
    const { x, y } = this.board.vertexCoordinates(vertexIndex);
    const neighbors = this.board.getVertexNeighbors(x, y);
    const edges = this.edgeManager.getVertexEdges(x, y);

    const result = [];

    for (let i = 0; i < neighbors.length; i++) {
      const neighbor = neighbors[i];
      const edge = edges[i];

      if (neighbor === -1 || edge === -1) {
        continue;
      }

      if (
        selectedOnly &&
        this.edgeManager.getState(edge) !== EDGE_CONFIG.STATES.ON
      ) {
        continue;
      }

      result.push(neighbor);
    }

    return result;
  }

  /**
   * 取得一條邊的兩端頂點。
   */
  getEdgeVertices(edgeIndex) {
    return this.edgeManager.getEdgeVertices(edgeIndex);
  }

  /**
   * 取得一條邊相鄰的格子。
   *
   * 邊界外側以 -1 表示。
   */
  getEdgeCells(edgeIndex) {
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
   * 計算所有頂點目前連接的 ON 邊數。
   */
  calculateDegrees() {
    this.degreeCache.fill(0);

    for (let edgeIndex = 0; edgeIndex < this.edgeCount; edgeIndex++) {
      if (
        this.edgeManager.getState(edgeIndex) !==
        EDGE_CONFIG.STATES.ON
      ) {
        continue;
      }

      const [a, b] = this.getEdgeVertices(edgeIndex);

      this.degreeCache[a]++;
      this.degreeCache[b]++;
    }

    return this.degreeCache;
  }

  /**
   * 取得指定頂點的度數。
   */
  getDegree(vertexIndex) {
    if (
      !Number.isInteger(vertexIndex) ||
      vertexIndex < 0 ||
      vertexIndex >= this.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }

    const [x, y] = this.board.vertexCoordinates(vertexIndex);

    return this.edgeManager.getVertexOnCount(x, y);
  }

  /**
   * 檢查所有頂點是否符合數迴的度數限制。
   *
   * 合法度數只能是 0 或 2。
   */
  hasValidDegrees() {
    const degrees = this.calculateDegrees();
    const validDegrees = EDGE_CONFIG.VALID_VERTEX_DEGREES;

    for (let i = 0; i < degrees.length; i++) {
      if (!validDegrees.includes(degrees[i])) {
        return false;
      }
    }

    return true;
  }

  /**
   * 取得度數不合法的頂點。
   */
  getInvalidDegreeVertices() {
    const degrees = this.calculateDegrees();
    const validDegrees = EDGE_CONFIG.VALID_VERTEX_DEGREES;

    const result = [];

    for (let i = 0; i < degrees.length; i++) {
      if (!validDegrees.includes(degrees[i])) {
        result.push({
          vertexIndex: i,
          degree: degrees[i],
          coordinates: this.board.vertexCoordinates(i)
        });
      }
    }

    return result;
  }

  /**
   * 取得目前所有 ON 邊形成的連通分量。
   *
   * 每個分量包含：
   * - vertices：分量中的頂點
   * - edges：分量中的邊
   * - isLoop：是否形成封閉迴路
   */
  getConnectedComponents() {
    const visitedVertices = new Uint8Array(this.vertexCount);
    const visitedEdges = new Uint8Array(this.edgeCount);

    const components = [];

    for (let start = 0; start < this.vertexCount; start++) {
      if (visitedVertices[start]) {
        continue;
      }

      if (this.getDegree(start) === 0) {
        continue;
      }

      const queue = [start];
      let head = 0;

      const vertices = [];
      const edges = [];

      visitedVertices[start] = 1;

      while (head < queue.length) {
        const current = queue[head++];

        vertices.push(current);

        const adjacentEdges = this.getVertexEdges(current);

        for (const edgeIndex of adjacentEdges) {
          if (
            this.edgeManager.getState(edgeIndex) !==
            EDGE_CONFIG.STATES.ON
          ) {
            continue;
          }

          if (!visitedEdges[edgeIndex]) {
            visitedEdges[edgeIndex] = 1;
            edges.push(edgeIndex);
          }

          const [a, b] = this.getEdgeVertices(edgeIndex);
          const next = a === current ? b : a;

          if (!visitedVertices[next]) {
            visitedVertices[next] = 1;
            queue.push(next);
          }
        }
      }

      const isLoop =
        vertices.length > 0 &&
        edges.length === vertices.length &&
        vertices.every(vertex => this.getDegree(vertex) === 2);

      components.push({
        vertices,
        edges,
        isLoop
      });
    }

    this.componentCache = components;

    return components;
  }

  /**
   * 計算目前 ON 邊的連通分量數量。
   */
  getComponentCount() {
    return this.getConnectedComponents().length;
  }

  /**
   * 檢查是否只有一個 ON 邊連通分量。
   */
  hasSingleComponent() {
    return this.getComponentCount() === 1;
  }

  /**
   * 檢查目前 ON 邊是否形成單一封閉迴路。
   */
  hasSingleLoop() {
    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length === 0) {
      return false;
    }

    if (!this.hasValidDegrees()) {
      return false;
    }

    const components = this.getConnectedComponents();

    return (
      components.length === 1 &&
      components[0].isLoop
    );
  }

  /**
   * 檢查是否已形成多個封閉迴路。
   */
  hasMultipleLoops() {
    const components = this.getConnectedComponents();

    let loopCount = 0;

    for (const component of components) {
      if (component.isLoop) {
        loopCount++;
      }
    }

    return loopCount > 1;
  }

  /**
   * 取得目前形成的封閉迴路數量。
   */
  getLoopCount() {
    const components = this.getConnectedComponents();

    let count = 0;

    for (const component of components) {
      if (component.isLoop) {
        count++;
      }
    }

    return count;
  }

  /**
   * 檢查指定邊是否會將同一連通分量中的兩個頂點連接。
   *
   * 若兩端已經連通，加入此邊會形成迴路。
   */
  wouldCreateCycle(edgeIndex) {
    if (
      this.edgeManager.getState(edgeIndex) !==
      EDGE_CONFIG.STATES.UNKNOWN
    ) {
      return false;
    }

    const [start, target] = this.getEdgeVertices(edgeIndex);

    return this.areConnected(start, target);
  }

  /**
   * 檢查兩個頂點是否透過 ON 邊連通。
   */
  areConnected(start, target) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(target) ||
      start < 0 ||
      target < 0 ||
      start >= this.vertexCount ||
      target >= this.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }

    if (start === target) {
      return true;
    }

    const visited = new Uint8Array(this.vertexCount);
    const queue = [start];

    visited[start] = 1;

    let head = 0;

    while (head < queue.length) {
      const current = queue[head++];
      const neighbors = this.getVertexNeighbors(current, true);

      for (const next of neighbors) {
        if (next === target) {
          return true;
        }

        if (!visited[next]) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }

    return false;
  }

  /**
   * 取得指定格子四周的邊狀態。
   */
  getCellTopology(cellIndex) {
    if (
      !Number.isInteger(cellIndex) ||
      cellIndex < 0 ||
      cellIndex >= this.cellCount
    ) {
      throw new RangeError("Invalid cell index.");
    }

    const { x, y } = this.board.cellCoordinates(cellIndex);
    const edges = this.edgeManager.getCellEdges(x, y);

    return {
      cellIndex,
      edges,
      states: edges.map(edge => this.edgeManager.getState(edge)),
      neighbors: this.board.getCellNeighbors(x, y)
    };
  }

  /**
   * 取得指定頂點的拓樸資訊。
   */
  getVertexTopology(vertexIndex) {
    if (
      !Number.isInteger(vertexIndex) ||
      vertexIndex < 0 ||
      vertexIndex >= this.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }

    const { x, y } = this.board.vertexCoordinates(vertexIndex);
    const edges = this.edgeManager.getVertexEdges(x, y);

    return {
      vertexIndex,
      coordinates: { x, y },
      edges,
      states: edges.map(edge =>
        edge === -1
          ? null
          : this.edgeManager.getState(edge)
      ),
      degree: this.getDegree(vertexIndex),
      neighbors: this.board.getVertexNeighbors(x, y)
    };
  }

  /**
   * 取得目前拓樸的整體摘要。
   */
  getSummary() {
    const components = this.getConnectedComponents();

    const onEdges = this.edgeManager.getOnEdges();

    let loopCount = 0;

    for (const component of components) {
      if (component.isLoop) {
        loopCount++;
      }
    }

    return {
      vertexCount: this.vertexCount,
      edgeCount: this.edgeCount,
      selectedEdgeCount: onEdges.length,
      componentCount: components.length,
      loopCount,
      validDegrees: this.hasValidDegrees(),
      singleLoop:
        components.length === 1 &&
        components[0]?.isLoop === true
    };
  }

  /**
   * 清除快取。
   */
  clearCache() {
    this.degreeCache.fill(0);
    this.componentCache = null;
  }
}

/**
 * 建立拓樸管理器。
 */
export function createTopology(board, edgeManager) {
  return new Topology(board, edgeManager);
}
