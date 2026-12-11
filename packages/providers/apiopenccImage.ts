/// <reference path="./types.d.ts" />

function imageMime(bytes: Uint8Array) {
  const header = Buffer.from(bytes.subarray(0, 12));
  if (header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (header[0] === 255 && header[1] === 216 && header[2] === 255) return "image/jpeg";
  if (header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  throw new Error("OpenCC 图片须为 PNG、JPEG 或 WebP 格式");
}

function decodeImage(data: string) {
  const base64 = data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s/g, "");
  if (!base64 || base64.length > Math.ceil(100 * 1024 * 1024 / 3) * 4 || !/^[a-z0-9+/]+={0,2}$/i.test(base64) || base64.length % 4 === 1) {
    throw new Error("OpenCC 图片 base64 无效或超过本地 100 MB 限制");
  }
  return Buffer.from(base64, "base64");
}

function getApiKey(context: ProviderContext) {
  const apiKey = typeof context.config.apiKey === "string" ? context.config.apiKey.trim() : "";
  if (!apiKey || apiKey.length > 8192 || /[\r\n]/.test(apiKey)) throw new Error("请在媒体模型设置中填写有效的 OpenCC API Key");
  return apiKey;
}

function mediaUrl(input: MediaInput, type: "image" | "video" | "audio") {
  if (input.type === "url") {
    const value = input.url.trim();
    if (value.length > 4000) throw new Error("OpenCC 参考素材地址不能超过 4000 个字符");
    if (/^asset:\/\//i.test(value)) {
      if (!/^asset:\/\/(?:\d+|asset-[a-z0-9_-]+)$/i.test(value)) throw new Error("OpenCC 素材地址须为有效的 asset:// 素材 ID");
      return value;
    }
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("参考素材须为不含凭据的 HTTP/HTTPS 或 asset:// 地址");
    return url.href;
  }
  if (type === "video") throw new Error("OpenCC 不支持以内嵌 base64 发送本地视频。请使用公网 HTTP/HTTPS 视频地址，或先在 OpenCC 注册素材后使用 asset:// 素材 ID");
  if (!new RegExp(`^${type}/[a-z0-9.+-]+$`, "i").test(input.mimeType)) throw new Error("参考素材 MIME 类型无效");
  let data = input.type === "binary" ? Buffer.from(input.data).toString("base64") : input.data;
  if (data.startsWith("data:")) {
    const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(data);
    if (!match || match[1].toLowerCase() !== input.mimeType.toLowerCase()) throw new Error("参考素材 Data URL 与 MIME 类型不一致");
    data = match[2];
  }
  data = data.replace(/\s/g, "");
  if (!data || !/^[a-z0-9+/]+={0,2}$/i.test(data) || data.length % 4 === 1 || data.length > Math.ceil(100 * 1024 * 1024 / 3) * 4) {
    throw new Error("参考素材 base64 无效或超过本地 100 MB 限制");
  }
  return `data:${input.mimeType};base64,${data}`;
}

async function videoJson(context: ProviderContext, path: string, signal: AbortSignal, body?: unknown) {
  const response = await context.tool.fetch(`https://apiopencc.com/v1/videos${path}`, {
    method: body === undefined ? "GET" : "POST", signal, redirect: "error",
    headers: { Authorization: `Bearer ${getApiKey(context)}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let result: unknown;
  try { result = await response.json(); }
  catch {
    signal.throwIfAborted();
    throw new Error(`OpenCC 视频接口返回非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok || !result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error(`OpenCC 视频请求失败（HTTP ${response.status}）：${context.tool.errorMessage(result)}`);
  }
  const payload = result as Record<string, unknown>;
  if (payload.code !== undefined) {
    if (payload.code !== "success" || !payload.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
      throw new Error(`OpenCC 视频请求失败：${context.tool.errorMessage(payload) || String(payload.code)}`);
    }
    return payload.data as Record<string, unknown>;
  }
  return payload;
}

async function downloadVideo(context: ProviderContext, address: string, signal: AbortSignal): Promise<MediaAsset[]> {
  let url = new URL(address, "https://apiopencc.com");
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("视频下载地址须为不含凭据的 HTTPS URL");
    // 跨域存储重定向只使用签名 URL，API Key 仅发送到 OpenCC 同源。
    const headers: Record<string, string> = {};
    if (url.origin === "https://apiopencc.com") headers.Authorization = `Bearer ${getApiKey(context)}`;
    const response = await context.tool.fetch(url, { signal, redirect: "manual", headers });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) throw new Error("视频下载重定向缺少地址");
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || Number(response.headers.get("content-length")) > 100 * 1024 * 1024) {
      await response.body?.cancel();
      throw new Error(`视频下载失败或超过本地 100 MB 限制（HTTP ${response.status}）`);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("视频下载内容为空");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 100 * 1024 * 1024) throw new Error("视频超过本地 100 MB 限制");
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    if (!size) throw new Error("视频下载内容为空");
    const mimeType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (mimeType && mimeType !== "application/octet-stream" && !mimeType.startsWith("video/")) throw new Error("视频下载返回了非视频内容");
    return [{ mediaType: "video", type: "binary", data: Buffer.concat(chunks, size), mimeType: mimeType?.startsWith("video/") ? mimeType : "video/mp4" }];
  }
  throw new Error("视频下载重定向次数过多");
}

async function waitForVideo(context: ProviderContext, taskId: string): Promise<MediaAsset[]> {
  const signal = AbortSignal.any([AbortSignal.timeout(1800000), ...(context.signal ? [context.signal] : [])]);
  try {
    while (true) {
      signal.throwIfAborted();
      const result = await videoJson(context, `/${encodeURIComponent(taskId)}`, signal);
      const status = String(result.status ?? "").toLowerCase();
      if (["failed", "failure"].includes(status)) {
        const error = result.error as { code?: unknown } | undefined;
        throw Object.assign(new Error(`生成失败（${String(error?.code ?? "unknown")}）：${context.tool.errorMessage(result.error ?? result.fail_reason)}`), { code: "MEDIA_TASK_FAILED" });
      }
      if (["completed", "success", "succeeded"].includes(status)) {
        return await downloadVideo(context, `/v1/videos/${encodeURIComponent(taskId)}/content`, signal);
      }
      if (!["queued", "not_start", "submitted", "in_progress", "running", "unknown"].includes(status)) throw new Error(`无法识别视频任务状态：${status || "缺失"}`);
      await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(signal.reason); };
        const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 5000);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
      });
    }
  } catch (error) {
    throw Object.assign(new Error(`OpenCC 视频任务 ${taskId}：${context.tool.errorMessage(error)}`), {
      code: (error as { code?: unknown })?.code,
      name: context.signal?.aborted ? "AbortError" : "Error",
    });
  }
}

export default {
  id: "apiopencc",
  label: "OpenCC",
  version: "1.1.10",
  readme: "使用自己的 OpenCC API Key。GPT Image 2 支持文生图和参考图编辑，预设 1024×1024。Seedance 2.0、2.0 Fast、2.0 Mini、2.5 和 2.5 Flash 支持异步视频生成与任务恢复，2.0 系列支持 4–15 秒，2.5 系列支持 4–30 秒，均支持自动时长；分辨率和比例预设 720p、16:9；混合参考预设最多 9 张图片、1 段视频和 1 段音频，实际组合以模型能力为准。视频其他上游参数可通过 metadata 透传。",
  rules: [{
    type: "input", field: "apiKey", title: "API Key", value: "",
    props: { type: "password", showPassword: true, autocomplete: "off" },
    validate: [{ required: true, message: "请填写 OpenCC API Key", trigger: "blur" }],
  }],
  models: [{
    id: "gpt-image-2",
    label: "GPT Image 2",
    type: "image",
    mode: ["text", "singleImage", "multiReference"],
    imageSizes: ["1024x1024"],
    imageRatios: ["1:1"],
    rules: [{
      type: "select", field: "quality", title: "画质", value: "low",
      options: [
        { label: "低 (low)", value: "low" },
        { label: "中 (medium)", value: "medium" },
        { label: "高 (high)", value: "high" },
        { label: "自动 (auto)", value: "auto" },
      ],
    }],
  }, {
    id: "dreamina-seedance-2.0",
    label: "Dreamina Seedance 2.0",
    type: "video",
    mode: ["text", "singleImage", ["imageReference:9", "videoReference:1", "audioReference:1"]],
    audio: "optional",
    durationResolutionMap: [{ duration: [-1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], resolution: ["720p"], ratio: ["16:9"] }],
  }, {
    id: "dreamina-seedance-2.0-fast",
    label: "Dreamina Seedance 2.0 Fast",
    type: "video",
    mode: ["text", "singleImage", ["imageReference:9", "videoReference:1", "audioReference:1"]],
    audio: "optional",
    durationResolutionMap: [{ duration: [-1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], resolution: ["720p"], ratio: ["16:9"] }],
  }, {
    id: "dreamina-seedance-2.0-mini",
    label: "Dreamina Seedance 2.0 Mini",
    type: "video",
    mode: ["text", "singleImage", ["imageReference:9", "videoReference:1", "audioReference:1"]],
    audio: "optional",
    durationResolutionMap: [{ duration: [-1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], resolution: ["720p"], ratio: ["16:9"] }],
  }, {
    id: "dreamina-seedance-2.5",
    label: "Dreamina Seedance 2.5",
    type: "video",
    mode: ["text", "singleImage", ["imageReference:9", "videoReference:1", "audioReference:1"]],
    audio: "optional",
    durationResolutionMap: [{ duration: [-1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30], resolution: ["720p"], ratio: ["16:9"] }],
  }, {
    id: "dreamina-seedance-2.5-flash",
    label: "Dreamina Seedance 2.5 Flash",
    type: "video",
    mode: ["text", "singleImage", ["imageReference:9", "videoReference:1", "audioReference:1"]],
    audio: "optional",
    durationResolutionMap: [{ duration: [-1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30], resolution: ["720p"], ratio: ["16:9"] }],
  }],
  async generateImage(request) {
    const apiKey = getApiKey(this);
    if (!request.model.trim() || !request.prompt.trim()) throw new Error("请选择图像模型并填写提示词");
    if (request.mask) throw new Error("OpenCC 当前适配暂不支持蒙版，请使用参考图编辑");
    if (request.n !== undefined && request.n !== 1) throw new Error("OpenCC 当前适配每次仅生成一张图片");
    if (request.outputFormat && request.outputFormat !== "png") throw new Error("OpenCC 当前适配不支持指定其他输出编码");
    if (request.size && !["1024x1024", "1K"].includes(request.size) || request.ratio && request.ratio !== "1:1") {
      throw new Error("OpenCC 当前预设仅支持 1024×1024、1:1，请重新选择尺寸和比例");
    }
    const quality = request.quality ?? request.other?.quality ?? "low";
    if (typeof quality !== "string" || !["low", "medium", "high", "auto"].includes(quality)) throw new Error("OpenCC 画质须为 low、medium、high 或 auto");
    const signal = AbortSignal.any([AbortSignal.timeout(600000), ...(this.signal ? [this.signal] : [])]);
    signal.throwIfAborted();
    const fields = { model: request.model, prompt: request.prompt, size: "1024x1024", quality, response_format: "b64_json" };
    const images = request.images ?? [];
    let body: string | Blob = JSON.stringify(fields);
    let contentType = "application/json";
    if (images.length) {
      // ACT: 供应商 VM 没有 FormData，使用 Blob 构造标准 multipart，文件名不使用外部输入。
      const boundary = `apiopencc${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      const parts: (string | Uint8Array<ArrayBuffer>)[] = Object.entries(fields).map(([name, value]) =>
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
      let totalBytes = 0;
      for (const [index, image] of images.entries()) {
        signal.throwIfAborted();
        let bytes: Uint8Array;
        if (image.type === "url") {
          const url = new URL(image.url);
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("参考图须使用不含凭据的 HTTP/HTTPS URL");
          // 参考图下载不能携带 OpenCC 的凭据。
          const response = await this.tool.fetch(url, { signal });
          if (!response.ok) throw new Error(`读取参考图失败：HTTP ${response.status}`);
          bytes = new Uint8Array(await response.arrayBuffer());
        } else {
          bytes = image.type === "base64" ? decodeImage(image.data) : image.data;
        }
        if ((totalBytes += bytes.byteLength) > 100 * 1024 * 1024) throw new Error("参考图总大小超过本地 100 MB 限制");
        const mimeType = imageMime(bytes);
        const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice(6);
        parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="image[]"; filename="reference${index + 1}.${extension}"\r\nContent-Type: ${mimeType}\r\n\r\n`, new Uint8Array(bytes), "\r\n");
      }
      parts.push(`--${boundary}--\r\n`);
      body = new Blob(parts);
      contentType = `multipart/form-data; boundary=${boundary}`;
    }
    const response = await this.tool.fetch(`https://apiopencc.com/v1/images/${images.length ? "edits" : "generations"}`, {
      method: "POST", signal, redirect: "error",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": contentType }, body,
    });
    let result: unknown;
    try { result = await response.json(); }
    catch {
      signal.throwIfAborted();
      throw new Error(`OpenCC 返回非 JSON 响应：HTTP ${response.status}`);
    }
    if (!response.ok || !result || typeof result !== "object" || "error" in result) {
      throw new Error(`OpenCC 生图失败（HTTP ${response.status}）：${this.tool.errorMessage(result) || "请检查 API Key、额度及模型权限"}`);
    }
    const data = "data" in result ? result.data : undefined;
    if (!Array.isArray(data) || data.length !== 1) throw new Error("OpenCC 未返回一张有效图片");
    const item: unknown = data[0];
    if (!item || typeof item !== "object" || !("b64_json" in item) || typeof item.b64_json !== "string") throw new Error("OpenCC 响应缺少 data[].b64_json");
    const bytes = decodeImage(item.b64_json);
    return [{ mediaType: "image", type: "base64", data: bytes.toString("base64"), mimeType: imageMime(bytes) }];
  },
  async generateVideo(request) {
    getApiKey(this);
    if (![
      "dreamina-seedance-2.0",
      "dreamina-seedance-2.0-fast",
      "dreamina-seedance-2.0-mini",
      "dreamina-seedance-2.5",
      "dreamina-seedance-2.5-flash",
      "dreamina-seedance-2-0-fast-260128",
    ].includes(request.model) || !request.prompt.trim()) throw new Error("请选择 Seedance 视频模型并填写提示词");
    if (request.firstFrame || request.lastFrame) throw new Error("请通过参考图片模式传入素材，当前文档未定义首尾帧角色");
    const extra = request.other ?? {};
    if (extra.metadata !== undefined && (!extra.metadata || typeof extra.metadata !== "object" || Array.isArray(extra.metadata))) throw new Error("metadata 须为对象");
    const metadata = { ...(extra.metadata as Record<string, unknown> | undefined) };
    const duration = request.duration ?? metadata.duration ?? 5;
    if (typeof duration !== "number" || !Number.isInteger(duration) || (duration !== -1 && (duration < 1 || duration > 3600))) throw new Error("视频时长须为 -1 或 1 至 3600 的整数，实际支持范围以模型为准");
    const ratio = request.ratio ?? metadata.ratio ?? metadata.aspect_ratio ?? "16:9";
    metadata.duration = duration;
    metadata.resolution = request.resolution ?? metadata.resolution ?? "720p";
    metadata.ratio = ratio;
    metadata.aspect_ratio = ratio;
    delete metadata.watermark;
    delete metadata.generate_audio;
    if (metadata.content !== undefined && !Array.isArray(metadata.content)) throw new Error("metadata.content 须为数组");
    const content = [...((metadata.content as unknown[] | undefined) ?? [])];
    for (const input of request.audios ?? []) content.push({ type: "audio_url", audio_url: { url: mediaUrl(input, "audio") } });
    for (const input of request.videos ?? []) content.push({ type: "video_url", video_url: { url: mediaUrl(input, "video") }, role: "reference_video" });
    if (content.length) metadata.content = content;
    const signal = AbortSignal.any([AbortSignal.timeout(120000), ...(this.signal ? [this.signal] : [])]);
    const result = await videoJson(this, "", signal, {
      model: request.model, prompt: request.prompt,
      images: (request.images ?? []).map(image => mediaUrl(image, "image")),
      metadata,
    });
    const taskId = result.task_id ?? result.id;
    if (typeof taskId !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(taskId)) throw new Error(`OpenCC 未返回有效视频任务 ID：${this.tool.errorMessage(result)}`);
    try { await this.saveTaskData?.({ kind: "apiopenccVideo", taskId }); }
    catch (error) { throw new Error(`OpenCC 视频任务 ${taskId} 已提交，保存恢复信息失败：${this.tool.errorMessage(error)}`); }
    return waitForVideo(this, taskId);
  },
  async resumeTask(data) {
    getApiKey(this);
    if (data.kind !== "apiopenccVideo" || typeof data.taskId !== "string" || !/^[a-zA-Z0-9_-]{1,256}$/.test(data.taskId)) throw new Error("OpenCC 视频恢复信息无效");
    return waitForVideo(this, data.taskId);
  },
} satisfies ProviderDefinition;
