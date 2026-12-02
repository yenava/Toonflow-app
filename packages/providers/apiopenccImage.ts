/// <reference path="./types.d.ts" />

function imageMime(bytes: Uint8Array) {
  const header = Buffer.from(bytes.subarray(0, 12));
  if (header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (header[0] === 255 && header[1] === 216 && header[2] === 255) return "image/jpeg";
  if (header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  throw new Error("APIOpenCC 图片须为 PNG、JPEG 或 WebP 格式");
}

function decodeImage(data: string) {
  const base64 = data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s/g, "");
  if (!base64 || base64.length > Math.ceil(100 * 1024 * 1024 / 3) * 4 || !/^[a-z0-9+/]+={0,2}$/i.test(base64) || base64.length % 4 === 1) {
    throw new Error("APIOpenCC 图片 base64 无效或超过本地 100 MB 限制");
  }
  return Buffer.from(base64, "base64");
}

export default {
  id: "apiopencc",
  label: "APIOpenCC",
  version: "1.0.0",
  readme: "使用自己的 APIOpenCC API Key。GPT Image 2 支持文生图、单图编辑和多参考图编辑；预设尺寸为 1024×1024，画质可选 low、medium、high、auto。每次生成一张图片，暂不支持蒙版局部重绘。",
  rules: [{
    type: "input", field: "apiKey", title: "API Key", value: "",
    props: { type: "password", showPassword: true, autocomplete: "off" },
    validate: [{ required: true, message: "请填写 APIOpenCC API Key", trigger: "blur" }],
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
  }],
  async generateImage(request) {
    const apiKey = typeof this.config.apiKey === "string" ? this.config.apiKey.trim() : "";
    if (!apiKey || apiKey.length > 8192 || /[\r\n]/.test(apiKey)) throw new Error("请在媒体模型设置中填写有效的 APIOpenCC API Key");
    if (!request.model.trim() || !request.prompt.trim()) throw new Error("请选择图像模型并填写提示词");
    if (request.mask) throw new Error("APIOpenCC 当前适配暂不支持蒙版，请使用参考图编辑");
    if (request.n !== undefined && request.n !== 1) throw new Error("APIOpenCC 当前适配每次仅生成一张图片");
    if (request.outputFormat && request.outputFormat !== "png") throw new Error("APIOpenCC 当前适配不支持指定其他输出编码");
    if (request.size && !["1024x1024", "1K"].includes(request.size) || request.ratio && request.ratio !== "1:1") {
      throw new Error("APIOpenCC 当前预设仅支持 1024×1024、1:1，请重新选择尺寸和比例");
    }
    const quality = request.quality ?? request.other?.quality ?? "low";
    if (typeof quality !== "string" || !["low", "medium", "high", "auto"].includes(quality)) throw new Error("APIOpenCC 画质须为 low、medium、high 或 auto");
    const signal = AbortSignal.any([AbortSignal.timeout(600000), ...(this.signal ? [this.signal] : [])]);
    signal.throwIfAborted();
    const fields = { model: request.model, prompt: request.prompt, size: "1024x1024", quality, response_format: "b64_json" };
    const images = request.images ?? [];
    let body: string | Blob = JSON.stringify(fields);
    let contentType = "application/json";
    if (images.length) {
      // ACT: 供应商 VM 没有 FormData，使用 Blob 构造标准 multipart，文件名不使用外部输入。
      const boundary = `apiopencc${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      const parts: (string | Uint8Array)[] = Object.entries(fields).map(([name, value]) =>
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
      let totalBytes = 0;
      for (const [index, image] of images.entries()) {
        signal.throwIfAborted();
        let bytes: Uint8Array;
        if (image.type === "url") {
          const url = new URL(image.url);
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error("参考图须使用不含凭据的 HTTP/HTTPS URL");
          // 参考图下载不能携带 APIOpenCC 的凭据。
          const response = await this.tool.fetch(url, { signal });
          if (!response.ok) throw new Error(`读取参考图失败：HTTP ${response.status}`);
          bytes = new Uint8Array(await response.arrayBuffer());
        } else {
          bytes = image.type === "base64" ? decodeImage(image.data) : image.data;
        }
        if ((totalBytes += bytes.byteLength) > 100 * 1024 * 1024) throw new Error("参考图总大小超过本地 100 MB 限制");
        const mimeType = imageMime(bytes);
        const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice(6);
        parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="image[]"; filename="reference${index + 1}.${extension}"\r\nContent-Type: ${mimeType}\r\n\r\n`, bytes, "\r\n");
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
      throw new Error(`APIOpenCC 返回非 JSON 响应：HTTP ${response.status}`);
    }
    if (!response.ok || !result || typeof result !== "object" || "error" in result) {
      throw new Error(`APIOpenCC 生图失败（HTTP ${response.status}）：${this.tool.errorMessage(result) || "请检查 API Key、额度及模型权限"}`);
    }
    const data = "data" in result ? result.data : undefined;
    if (!Array.isArray(data) || data.length !== 1) throw new Error("APIOpenCC 未返回一张有效图片");
    const item: unknown = data[0];
    if (!item || typeof item !== "object" || !("b64_json" in item) || typeof item.b64_json !== "string") throw new Error("APIOpenCC 响应缺少 data[].b64_json");
    const bytes = decodeImage(item.b64_json);
    return [{ mediaType: "image", type: "base64", data: bytes.toString("base64"), mimeType: imageMime(bytes) }];
  },
} satisfies ProviderDefinition;
