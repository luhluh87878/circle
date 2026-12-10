/**
 * Connectivity and Loop Validation
 * Slitherlink Generator
 *
 * 負責檢查已確定 ON 的邊是否可能形成單一封閉迴路。
 *
 * 檢查項目：
 * 1. ON 邊不能形成分離的封閉小迴路。
 * 2. 已形成的路徑不能出現不可能連接的分支。
 * 3. 所有 ON 邊必須仍有機會連接成同一個迴路。
 * 4. 完整解答必須恰好形成一個封閉迴路。
 */

import { EDGE_CONFIG } from "../config.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

export class ConnectivityChecker {
  constructor(board, edgeManager) {
    if (!board || !edgeManager) {
      throw new TypeError("Board and EdgeManager are required.");
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.vertexCount = board.vertexCount;
    this.edgeCount = edgeManager.edgeCount;

    this.parent = new Int32Array(this.vertexCount);
    this.rank = new Uint8Array(this.vertexCount);

    this.reset();
  }

  reset() {
    for (let i = 0; i < this.vertexCount; i++) {
      this.parent[i] = i;
      this.rank[i] = 0;
    }

    return this;
  }

  find(vertex) {
    if (
      !Number.isInteger(vertex) ||
      vertex < 0 ||
      vertex >= this.vertexCount
    ) {
      throw new RangeError("Invalid vertex index.");
    }

    let root = vertex;

    while (this.parent[root] !== root) {
      root = this.parent[root];
    }

    while (this.parent[vertex] !== vertex) {
      const next = this.parent[vertex];
      this.parent[vertex] = root;
      vertex = next;
    }

    return root;
  }

  union(a, b) {
    let rootA = this.find(a);
    let rootB = this.find(b);

    if (rootA === rootB) {
      return false;
    }

    if (this.rank[rootA] < this.rank[rootB]) {
      [rootA, rootB] = [rootB, rootA];
    }

    this.parent[rootB] = rootA;

    if (this.rank[rootA] === this.rank[rootB]) {
      this.rank[rootA]++;
    }

    return true;
  }

  connected(a, b) {
    return this.find(a) === this.find(b);
  }

  /**
   * 取得目前所有 ON 邊的連通分量。
   */
  getComponents() {
    this.reset();

    const activeVertices = new Set();
    const onEdges = this.edgeManager.getOnEdges();

    for (const edge of onEdges) {
      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      this.union(a, b);

      activeVertices.add(a);
      activeVertices.add(b);
    }

    const components = new Map();

    for (const vertex of activeVertices) {
      const root = this.find(vertex);

      if (!components.has(root)) {
        components.set(root, {
          root,
          vertices: [],
          edges: []
        });
      }

      components.get(root).vertices.push(vertex);
    }

    for (const edge of onEdges) {
      const [a] =
        this.edgeManager.getEdgeVertices(edge);

      const root = this.find(a);
      components.get(root).edges.push(edge);
    }

    return [...components.values()];
  }

  /**
   * 檢查目前 ON 邊是否已形成封閉迴路。
   */
  hasClosedLoop() {
    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length < 4) {
      return false;
    }

    const degree = new Uint8Array(this.vertexCount);

    for (const edge of onEdges) {
      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      degree[a]++;
      degree[b]++;
    }

    for (let i = 0; i < this.vertexCount; i++) {
      if (degree[i] !== 0 && degree[i] !== 2) {
        return false;
      }
    }

    const components = this.getComponents();

    return components.length === 1;
  }

  /**
   * 檢查是否存在已完成的獨立小迴路。
   *
   * 若目前只有一個封閉分量，且仍有其他 UNKNOWN 邊，
   * 不能直接判定為錯誤；但該封閉分量已無法再與其他
   * ON 邊連接，因此只要還存在其他 ON 分量，就屬於衝突。
   */
  hasPrematureClosedLoop() {
    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length === 0) {
      return false;
    }

    const degree = new Uint8Array(this.vertexCount);

    for (const edge of onEdges) {
      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      degree[a]++;
      degree[b]++;
    }

    const components = this.getComponents();

    for (const component of components) {
      const closed = component.vertices.every(
        vertex => degree[vertex] === 2
      );

      if (closed && components.length > 1) {
        return true;
      }
    }

    return false;
  }

  /**
   * 檢查目前 ON 邊是否仍可能連接成單一迴路。
   *
   * 注意：這是必要條件檢查，不代表一定存在可行解。
   */
  canStillConnect() {
    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length === 0) {
      return true;
    }

    const components = this.getComponents();

    if (components.length <= 1) {
      return true;
    }

    if (this.hasPrematureClosedLoop()) {
      return false;
    }

    return this.hasPotentialConnections(components);
  }

  /**
   * 建立 UNKNOWN 邊構成的潛在連接圖。
   *
   * 每個目前的 ON 連通分量視為一個節點，
   * UNKNOWN 邊若能連接兩個不同分量，便建立連接關係。
   */
  hasPotentialConnections(components) {
    const componentOf = new Int32Array(this.vertexCount);
    componentOf.fill(-1);

    for (let i = 0; i < components.length; i++) {
      for (const vertex of components[i].vertices) {
        componentOf[vertex] = i;
      }
    }

    const graph = Array.from(
      { length: components.length },
      () => new Set()
    );

    for (let edge = 0; edge < this.edgeCount; edge++) {
      if (this.edgeManager.getState(edge) !== UNKNOWN) {
        continue;
      }

      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      const componentA = componentOf[a];
      const componentB = componentOf[b];

      if (
        componentA === -1 ||
        componentB === -1 ||
        componentA === componentB
      ) {
        continue;
      }

      graph[componentA].add(componentB);
      graph[componentB].add(componentA);
    }

    const visited = new Uint8Array(components.length);
    const queue = [0];

    visited[0] = 1;

    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];

      for (const neighbor of graph[current]) {
        if (visited[neighbor]) {
          continue;
        }

        visited[neighbor] = 1;
        queue.push(neighbor);
      }
    }

    return visited.every(value => value === 1);
  }

  /**
   * 檢查是否存在頂點度數衝突。
   */
  hasDegreeContradiction() {
    const degree = new Uint8Array(this.vertexCount);

    for (const edge of this.edgeManager.getOnEdges()) {
      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      degree[a]++;
      degree[b]++;
    }

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      if (degree[vertex] > 2) {
        return true;
      }
    }

    return false;
  }

  /**
   * 綜合檢查目前的連通狀態。
   */
  checkPartial() {
    if (this.hasDegreeContradiction()) {
      return {
        valid: false,
        reason: "VERTEX_DEGREE_EXCEEDED"
      };
    }

    if (this.hasPrematureClosedLoop()) {
      return {
        valid: false,
        reason: "PREMATURE_CLOSED_LOOP"
      };
    }

    if (!this.canStillConnect()) {
      return {
        valid: false,
        reason: "DISCONNECTED_COMPONENTS"
      };
    }

    return {
      valid: true,
      reason: null
    };
  }

  /**
   * 檢查完整邊狀態是否恰好形成一個封閉迴路。
   */
  checkComplete() {
    for (let edge = 0; edge < this.edgeCount; edge++) {
      const state = this.edgeManager.getState(edge);

      if (state === UNKNOWN) {
        return {
          valid: false,
          reason: "UNKNOWN_EDGE_REMAINS"
        };
      }

      if (state !== ON && state !== OFF) {
        return {
          valid: false,
          reason: "INVALID_EDGE_STATE"
        };
      }
    }

    const onEdges = this.edgeManager.getOnEdges();

    if (onEdges.length < 4) {
      return {
        valid: false,
        reason: "LOOP_TOO_SHORT"
      };
    }

    const degree = new Uint8Array(this.vertexCount);

    for (const edge of onEdges) {
      const [a, b] =
        this.edgeManager.getEdgeVertices(edge);

      degree[a]++;
      degree[b]++;
    }

    for (let vertex = 0; vertex < this.vertexCount; vertex++) {
      if (degree[vertex] !== 0 && degree[vertex] !== 2) {
        return {
          valid: false,
          reason: "INVALID_VERTEX_DEGREE",
          vertex,
          degree: degree[vertex]
        };
      }
    }

    const components = this.getComponents();

    if (components.length !== 1) {
      return {
        valid: false,
        reason: "MULTIPLE_LOOPS",
        componentCount: components.length
      };
    }

    return {
      valid: true,
      reason: null,
      edgeCount: onEdges.length,
      vertexCount: components[0].vertices.length
    };
  }

  /**
   * 取得目前連通狀態摘要。
   */
  getStatistics() {
    const components = this.getComponents();
    const onEdges = this.edgeManager.getOnEdges();

    return {
      onEdgeCount: onEdges.length,
      componentCount: components.length,
      componentSizes: components.map(component => ({
        vertexCount: component.vertices.length,
        edgeCount: component.edges.length
      })),
      hasClosedLoop: this.hasClosedLoop(),
      hasPrematureClosedLoop:
        this.hasPrematureClosedLoop()
    };
  }
}

/**
 * 建立連通性檢查器。
 */
export function createConnectivityChecker(
  board,
  edgeManager
) {
  return new ConnectivityChecker(
    board,
    edgeManager
  );
}

/**
 * 檢查部分解答的連通性。
 */
export function checkPartialConnectivity(
  board,
  edgeManager
) {
  return new ConnectivityChecker(
    board,
    edgeManager
  ).checkPartial();
}

/**
 * 檢查完整解答是否形成單一封閉迴路。
 */
export function checkCompleteConnectivity(
  board,
  edgeManager
) {
  return new ConnectivityChecker(
    board,
    edgeManager
  ).checkComplete();
}
