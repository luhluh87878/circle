
/**
 * Slitherlink Generator
 * File: js/config.js
 *
 * 全域設定中心
 *
 * 管理：
 * 1. 專案基本資訊
 * 2. 棋盤尺寸
 * 3. 邊的狀態
 * 4. 題目生成參數
 * 5. 數字線索密度
 * 6. 隨機數設定
 * 7. Solver 搜尋限制
 * 8. 連通性檢查設定
 * 9. Worker 設定
 * 10. PDF 輸出設定
 * 11. 系統狀態與訊息類型
 *
 * 本檔案只負責定義設定，不執行生成或求解。
 */

/* =========================================================
 * 1. 深層凍結工具
 * ======================================================= */

function deepFreeze(object) {
  if (
    object === null ||
    typeof object !== "object" ||
    Object.isFrozen(object)
  ) {
    return object;
  }

  Object.freeze(object);

  for (const key of Object.keys(object)) {
    deepFreeze(object[key]);
  }

  return object;
}

/* =========================================================
 * 2. 專案基本資訊
 * ======================================================= */

export const APP_CONFIG = deepFreeze({
  NAME: "Slitherlink Generator",
  VERSION: "1.0.0",
  DESCRIPTION: "Randomized Slitherlink Puzzle Generator",
  LOCALE: "zh-TW",
});

/* =========================================================
 * 3. 棋盤尺寸設定
 * ======================================================= */

export const BOARD_CONFIG = deepFreeze({
  MIN_WIDTH: 5,
  MIN_HEIGHT: 5,

  MAX_WIDTH: 50,
  MAX_HEIGHT: 50,

  MAX_CELLS: 2500,

  DEFAULT_WIDTH: 20,
  DEFAULT_HEIGHT: 20,

  PRESET_SIZES: [15, 20, 25, 30, 40, 50],

  ALLOW_RECTANGULAR: true,
});

/* =========================================================
 * 4. 邊的狀態設定
 * ======================================================= */

export const EDGE_CONFIG = deepFreeze({
  STATES: {
    UNKNOWN: -1,
    OFF: 0,
    ON: 1,
  },

  EDGES_PER_CELL: 4,
  MAX_EDGES_PER_VERTEX: 4,

  VALID_VERTEX_DEGREES: [0, 2],
});

/* =========================================================
 * 5. 題目生成設定
 * ======================================================= */

export const GENERATION_CONFIG = deepFreeze({
  DEFAULT_COUNT: 1,

  ALLOWED_COUNTS: [1, 5, 10, 20],
  MAX_COUNT: 20,

  // 單一道題目的迴路生成上限
  MAX_LOOP_ATTEMPTS: 300,

  // 單一道題目的完整生成上限
  MAX_PUZZLE_ATTEMPTS: 100,

  // 線索移除時的最大嘗試次數
  MAX_CLUE_REMOVAL_ATTEMPTS: 2500,

  // 必須具有唯一解
  REQUIRE_UNIQUE_SOLUTION: true,

  // 必須通過獨立答案驗證
  REQUIRE_VALIDATOR_PASS: true,

  // Solver 的解答必須與原始生成迴路一致
  REQUIRE_SOLUTION_MATCH: true,
});

/* =========================================================
 * 6. 數字線索密度設定
 * ======================================================= */

/**
 * RETAINED_RATIO：
 * 代表希望保留的線索比例。
 *
 * 這是生成目標，不是強制結果。
 * 最終線索數量仍須以唯一解驗證為準。
 */

export const DENSITY_CONFIG = deepFreeze({
  DEFAULT: "normal",

  PROFILES: {
    high: {
      LABEL: "較多線索",
      RETAINED_RATIO: 0.75,
    },

    normal: {
      LABEL: "一般",
      RETAINED_RATIO: 0.55,
    },

    low: {
      LABEL: "較少線索",
      RETAINED_RATIO: 0.4,
    },
  },
});

/* =========================================================
 * 7. 隨機數設定
 * ======================================================= */

export const RANDOM_CONFIG = deepFreeze({
  // null 代表自動產生新種子
  DEFAULT_SEED: null,

  MIN_SEED: 1,
  MAX_SEED: 0xFFFFFFFF,

  // 使用可重現的偽隨機數演算法
  ALGORITHM: "mulberry32",

  // 記錄每道題目的隨機種子
  RECORD_SEED: true,

  // 允許使用者指定種子重新生成
  ALLOW_CUSTOM_SEED: true,

  // 每道題目使用獨立的隨機種子
  INDEPENDENT_SEED_PER_PUZZLE: true,
});

/* =========================================================
 * 8. Solver 搜尋設定
 * ======================================================= */

export const SOLVER_CONFIG = deepFreeze({
  // 找到兩組解即可判定為 MULTIPLE
  MAX_SOLUTIONS: 2,

  // 單次搜尋時間上限
  MAX_SEARCH_TIME_MS: 10000,

  // 單次搜尋節點上限
  MAX_SEARCH_NODES: 2000000,

  // 搜尋策略
  USE_DFS: true,
  USE_MRV: true,
  USE_PROPAGATION: true,
  USE_TRAIL: true,

  // 連通性剪枝
  USE_CONNECTIVITY_PRUNING: true,

  // 回滾並查集
  USE_ROLLBACK_UNION_FIND: true,

  // 同優先級候選分支隨機排序
  RANDOMIZE_BRANCH_ORDER: true,
});

/* =========================================================
 * 9. 連通性檢查設定
 * ======================================================= */

export const CONNECTIVITY_CONFIG = deepFreeze({
  ALGORITHM: "BFS",

  // 最終答案必須只有一個封閉迴路
  REQUIRE_SINGLE_LOOP: true,

  // 防止形成多個獨立封閉迴路
  PREVENT_MULTIPLE_LOOPS: true,

  // 頂點度數只能為 0 或 2
  REQUIRE_VALID_VERTEX_DEGREE: true,
});

/* =========================================================
 * 10. 生成重試設定
 * ======================================================= */

export const RETRY_CONFIG = deepFreeze({
  // 單題最多完整生成嘗試次數
  MAX_ATTEMPTS_PER_PUZZLE: 100,

  // 批次生成遇到失敗時是否停止
  STOP_ON_FAILURE: true,

  // 是否允許回傳已成功生成的部分題目
  ALLOW_PARTIAL_RESULTS: true,

  // 未確認唯一解的題目禁止輸出
  REJECT_INCOMPLETE_PUZZLES: true,
});

/* =========================================================
 * 11. Worker 設定
 * ======================================================= */

export const WORKER_CONFIG = deepFreeze({
  ENABLED: true,

  SCRIPT_URL: "./js/worker/generator-worker.js",

  PROGRESS_INTERVAL_MS: 200,

  ALLOW_CANCELLATION: true,
});

/* =========================================================
 * 12. PDF 輸出設定
 * ======================================================= */

export const PDF_CONFIG = deepFreeze({
  DEFAULT_PAPER: "A4",

  DEFAULT_ORIENTATION: "portrait",

  PAPER_SIZES: {
    A4: {
      WIDTH_MM: 210,
      HEIGHT_MM: 297,
    },

    A3: {
      WIDTH_MM: 297,
      HEIGHT_MM: 420,
    },
  },

  MARGIN_MM: 12,

  // 題目與答案必須對齊
  ALIGN_PUZZLE_AND_SOLUTION: true,

  // 每道題目後面緊接對應答案
  INTERLEAVE_PAGES: true,

  // 使用向量圖形
  USE_VECTOR_GRAPHICS: true,

  SHOW_PUZZLE_NUMBER: true,
  SHOW_NAME_FIELD: true,
  SHOW_DATE_FIELD: true,
  SHOW_SEED: false,

  GRID_LINE_WIDTH_MM: 0.2,
  SOLUTION_LINE_WIDTH_MM: 0.65,

  CLUE_FONT_SIZE_PT: 9,
});

/* =========================================================
 * 13. Solver 狀態
 * ======================================================= */

export const SOLVER_STATUS = deepFreeze({
  UNSAT: "UNSAT",
  UNIQUE: "UNIQUE",
  MULTIPLE: "MULTIPLE",
  INCOMPLETE: "INCOMPLETE",
  CANCELLED: "CANCELLED",
});

/* =========================================================
 * 14. Generator 狀態
 * ======================================================= */

export const GENERATOR_STATUS = deepFreeze({
  IDLE: "IDLE",
  INITIALIZING: "INITIALIZING",
  GENERATING_LOOP: "GENERATING_LOOP",
  GENERATING_CLUES: "GENERATING_CLUES",
  VERIFYING: "VERIFYING",
  VALIDATING: "VALIDATING",
  EXPORTING: "EXPORTING",
  COMPLETE: "COMPLETE",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
});

/* =========================================================
 * 15. Worker 訊息類型
 * ======================================================= */

export const WORKER_MESSAGE = deepFreeze({
  START: "START",
  CANCEL: "CANCEL",

  PROGRESS: "PROGRESS",
  COMPLETE: "COMPLETE",
  ERROR: "ERROR",
  CANCELLED: "CANCELLED",
});

/* =========================================================
 * 16. 統一錯誤代碼
 * ======================================================= */

export const ERROR_CODE = deepFreeze({
  INVALID_SETTINGS: "INVALID_SETTINGS",
  INVALID_BOARD_SIZE: "INVALID_BOARD_SIZE",
  INVALID_DENSITY: "INVALID_DENSITY",
  INVALID_COUNT: "INVALID_COUNT",
  INVALID_SEED: "INVALID_SEED",

  LOOP_GENERATION_FAILED: "LOOP_GENERATION_FAILED",
  CLUE_GENERATION_FAILED: "CLUE_GENERATION_FAILED",

  SOLVER_TIMEOUT: "SOLVER_TIMEOUT",
  SOLVER_NODE_LIMIT: "SOLVER_NODE_LIMIT",
  SOLVER_INCOMPLETE: "SOLVER_INCOMPLETE",

  NO_SOLUTION: "NO_SOLUTION",
  MULTIPLE_SOLUTIONS: "MULTIPLE_SOLUTIONS",

  VALIDATION_FAILED: "VALIDATION_FAILED",

  GENERATION_LIMIT: "GENERATION_LIMIT",
  WORKER_ERROR: "WORKER_ERROR",
  EXPORT_FAILED: "EXPORT_FAILED",
});

/* =========================================================
 * 17. 棋盤尺寸驗證
 * ======================================================= */

/**
 * 驗證棋盤尺寸並計算棋盤結構數量。
 *
 * @param {number} width
 * @param {number} height
 *
 * @returns {{
 *   valid: boolean,
 *   errors: string[],
 *   cells: number,
 *   vertices: number,
 *   edges: number
 * }}
 */

export function validateBoardSize(width, height) {
  const errors = [];

  const validWidth =
    Number.isSafeInteger(width) &&
    width >= BOARD_CONFIG.MIN_WIDTH &&
    width <= BOARD_CONFIG.MAX_WIDTH;

  const validHeight =
    Number.isSafeInteger(height) &&
    height >= BOARD_CONFIG.MIN_HEIGHT &&
    height <= BOARD_CONFIG.MAX_HEIGHT;

  if (!validWidth) {
    errors.push(
      `寬度必須介於 ${BOARD_CONFIG.MIN_WIDTH}～${BOARD_CONFIG.MAX_WIDTH} 之間。`
    );
  }

  if (!validHeight) {
    errors.push(
      `高度必須介於 ${BOARD_CONFIG.MIN_HEIGHT}～${BOARD_CONFIG.MAX_HEIGHT} 之間。`
    );
  }

  if (!validWidth || !validHeight) {
    return {
      valid: false,
      errors,
      cells: 0,
      vertices: 0,
      edges: 0,
    };
  }

  if (!BOARD_CONFIG.ALLOW_RECTANGULAR && width !== height) {
    errors.push("目前不允許使用長方形棋盤。");
  }

  const cells = width * height;

  if (cells > BOARD_CONFIG.MAX_CELLS) {
    errors.push(
      `棋盤總格數不得超過 ${BOARD_CONFIG.MAX_CELLS} 格。`
    );
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      cells: 0,
      vertices: 0,
      edges: 0,
    };
  }

  return {
    valid: true,
    errors: [],
    cells,
    vertices: (width + 1) * (height + 1),
    edges: 2 * width * height + width + height,
  };
}

/* =========================================================
 * 18. 生成設定驗證
 * ======================================================= */

/**
 * 驗證線索密度。
 *
 * @param {string} density
 * @returns {boolean}
 */

export function validateDensity(density) {
  return Object.hasOwn(DENSITY_CONFIG.PROFILES, density);
}

/**
 * 驗證生成數量。
 *
 * @param {number} count
 * @returns {boolean}
 */

export function validateGenerationCount(count) {
  return (
    Number.isSafeInteger(count) &&
    GENERATION_CONFIG.ALLOWED_COUNTS.includes(count)
  );
}

/**
 * 驗證隨機種子。
 *
 * @param {number|null} seed
 * @returns {boolean}
 */

export function validateSeed(seed) {
  if (seed === null) {
    return true;
  }

  return (
    Number.isSafeInteger(seed) &&
    seed >= RANDOM_CONFIG.MIN_SEED &&
    seed <= RANDOM_CONFIG.MAX_SEED
  );
}

/* =========================================================
 * 19. 建立標準化生成設定
 * ======================================================= */

/**
 * 將使用者輸入轉換成統一的生成設定。
 *
 * @param {object} options
 *
 * @returns {{
 *   valid: boolean,
 *   errors: string[],
 *   settings: object|null
 * }}
 */

export function createGenerationSettings(options = {}) {
  const {
    width = BOARD_CONFIG.DEFAULT_WIDTH,
    height = BOARD_CONFIG.DEFAULT_HEIGHT,
    density = DENSITY_CONFIG.DEFAULT,
    count = GENERATION_CONFIG.DEFAULT_COUNT,
    seed = RANDOM_CONFIG.DEFAULT_SEED,
  } = options;

  const errors = [];

  const board = validateBoardSize(width, height);

  if (!board.valid) {
    errors.push(...board.errors);
  }

  if (!validateDensity(density)) {
    errors.push(`不支援的線索密度：${String(density)}`);
  }

  if (!validateGenerationCount(count)) {
    errors.push(
      `生成數量必須為：${GENERATION_CONFIG.ALLOWED_COUNTS.join("、")}。`
    );
  }

  if (!validateSeed(seed)) {
    errors.push("隨機種子格式不正確。");
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      settings: null,
    };
  }

  return {
    valid: true,
    errors: [],

    settings: {
      width,
      height,
      density,
      count,
      seed,

      cells: board.cells,
      vertices: board.vertices,
      edges: board.edges,

      retainedClueRatio:
        DENSITY_CONFIG.PROFILES[density].RETAINED_RATIO,
    },
  };
}
