/**
 * Slitherlink Generator Worker
 *
 * 負責在背景執行題目生成，避免大量搜尋運算阻塞主執行緒。
 *
 * 接收訊息：
 * - START
 * - CANCEL
 *
 * 傳送訊息：
 * - PROGRESS
 * - COMPLETE
 * - ERROR
 * - CANCELLED
 */

import {
  WORKER_MESSAGE,
  GENERATOR_STATUS,
  ERROR_CODE,
  WORKER_CONFIG
} from "../config.js";

import {
  SlitherlinkGenerator
} from "../generator/generator.js";

let currentGenerator = null;
let currentTaskId = null;

/**
 * 傳送 Worker 訊息。
 */
function postMessageSafe(type, payload = {}) {
  self.postMessage({
    type,
    taskId: currentTaskId,
    timestamp: Date.now(),
    ...payload
  });
}

/**
 * 驗證 Worker 請求。
 */
function validateRequest(data) {
  if (!data || typeof data !== "object") {
    return {
      valid: false,
      error: "Invalid worker request."
    };
  }

  if (typeof data.taskId !== "string" &&
      typeof data.taskId !== "number") {
    return {
      valid: false,
      error: "Missing or invalid taskId."
    };
  }

  if (
    data.settings !== undefined &&
    (
      data.settings === null ||
      typeof data.settings !== "object" ||
      Array.isArray(data.settings)
    )
  ) {
    return {
      valid: false,
      error: "Invalid generation settings."
    };
  }

  if (
    data.options !== undefined &&
    (
      data.options === null ||
      typeof data.options !== "object" ||
      Array.isArray(data.options)
    )
  ) {
    return {
      valid: false,
      error: "Invalid generation options."
    };
  }

  return {
    valid: true
  };
}

/**
 * 執行生成任務。
 */
async function startGeneration(data) {
  if (currentGenerator) {
    postMessageSafe(WORKER_MESSAGE.ERROR, {
      code: ERROR_CODE.WORKER_ERROR,
      message: "A generation task is already running."
    });

    return;
  }

  const validation = validateRequest(data);

  if (!validation.valid) {
    currentTaskId = data?.taskId ?? null;

    postMessageSafe(WORKER_MESSAGE.ERROR, {
      code: ERROR_CODE.INVALID_SETTINGS,
      message: validation.error
    });

    currentTaskId = null;
    return;
  }

  currentTaskId = data.taskId;

  try {
    currentGenerator = new SlitherlinkGenerator(
      data.settings ?? {},
      data.options ?? {}
    );

    /**
     * 將生成器進度轉發至主執行緒。
     */
    currentGenerator.onProgress(progress => {
      if (!currentGenerator) {
        return;
      }

      postMessageSafe(WORKER_MESSAGE.PROGRESS, {
        progress
      });
    });

    postMessageSafe(WORKER_MESSAGE.PROGRESS, {
      progress: {
        status: GENERATOR_STATUS.INITIALIZING,
        completed: 0,
        requested:
          data.settings?.count ?? 1,
        currentAttempt: 0,
        phase: "INITIALIZING"
      }
    });

    const result = await currentGenerator.generate();

    if (
      result.status === GENERATOR_STATUS.CANCELLED
    ) {
      postMessageSafe(WORKER_MESSAGE.CANCELLED, {
        result
      });

      return;
    }

    if (result.status === GENERATOR_STATUS.FAILED) {
      postMessageSafe(WORKER_MESSAGE.ERROR, {
        code: ERROR_CODE.GENERATION_LIMIT,
        message: "Puzzle generation failed.",
        result
      });

      return;
    }

    postMessageSafe(WORKER_MESSAGE.COMPLETE, {
      result
    });
  } catch (error) {
    postMessageSafe(WORKER_MESSAGE.ERROR, {
      code: ERROR_CODE.WORKER_ERROR,
      message:
        error instanceof Error
          ? error.message
          : String(error)
    });
  } finally {
    currentGenerator = null;
    currentTaskId = null;
  }
}

/**
 * 取消目前任務。
 */
function cancelGeneration(data) {
  if (!currentGenerator) {
    return;
  }

  if (
    data?.taskId !== undefined &&
    data.taskId !== currentTaskId
  ) {
    return;
  }

  const cancelled = currentGenerator.cancel();

  if (cancelled) {
    postMessageSafe(WORKER_MESSAGE.PROGRESS, {
      progress: {
        status: GENERATOR_STATUS.CANCELLED,
        phase: "CANCELLING"
      }
    });
  }
}

/**
 * 處理主執行緒傳入的訊息。
 */
self.addEventListener("message", event => {
  const data = event.data;

  if (!data || typeof data !== "object") {
    return;
  }

  switch (data.type) {
    case WORKER_MESSAGE.START:
      startGeneration(data);
      break;

    case WORKER_MESSAGE.CANCEL:
      cancelGeneration(data);
      break;

    default:
      postMessageSafe(WORKER_MESSAGE.ERROR, {
        code: ERROR_CODE.WORKER_ERROR,
        message: `Unknown worker message type: ${String(data.type)}`
      });
      break;
  }
});

/**
 * 捕捉未處理的 Worker 錯誤。
 */
self.addEventListener("error", event => {
  postMessageSafe(WORKER_MESSAGE.ERROR, {
    code: ERROR_CODE.WORKER_ERROR,
    message:
      event.message || "Unexpected worker error."
  });
});

/**
 * 捕捉未處理的 Promise 錯誤。
 */
self.addEventListener("unhandledrejection", event => {
  postMessageSafe(WORKER_MESSAGE.ERROR, {
    code: ERROR_CODE.WORKER_ERROR,
    message:
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason)
  });
});
