# OpenCC 版本使用说明

OpenCC 是本工作台的官方模型供应商。在「设置 → 文本模型」或「设置 → 媒体模型」打开 OpenCC 卡片，填写自己的 API Key 即可配置对应模型。

## 文本模型

1. 打开「设置 → 文本模型」，点击 OpenCC 的「配置 API Key」。
2. 填入自己的 OpenCC API Key，等待获取模型列表后保存。
3. 接口地址为 `https://apiopencc.com/v1`，协议为 `openai-completions`。
4. 添加后可点击「配置」修改 Key、刷新模型，并删除不需要的非文本模型。模型能否调用以该 Key 的权限为准。

## 图像模型

1. 打开「设置 → 媒体模型」，点击 OpenCC 的「配置 API Key」。
2. 填入自己的 API Key 并保存。
3. 在图片节点选择 `OpenCC / GPT Image 2`，尺寸 `1024x1024`、比例 `1:1`，填写提示词即可文生图。
4. 提供一张或多张参考图时，自动切换到参考图编辑接口。支持 PNG、JPEG、WebP 输入，本地限制参考图合计不超过 100 MB。
5. 节点的画质选项支持 `low`（默认）、`medium`、`high`、`auto`。

适配依据为用户提供的生图 skill：文生图使用 `POST /v1/images/generations`（JSON），参考图编辑使用 `POST /v1/images/edits`（multipart，重复 `image[]` 字段），读取 `data[].b64_json` 作为生成图片。单次请求最多等待 10 分钟，支持用户取消，不自动重试付费生成请求。

当前预设每次生成一张方图，不支持蒙版重绘、其他比例或指定其他输出编码。后续扩展应先核实 OpenCC 的实际接口能力。

## 视频模型

1. 在「设置 → 媒体模型」添加 OpenCC 并填写自己的 API Key。已安装旧版媒体供应商的用户通过升级入口更新到 1.1.10。
2. 在视频生成节点选择 OpenCC 的 Dreamina Seedance 2.0、2.0 Fast、2.0 Mini、2.5 或 2.5 Flash，对应模型 ID 为 `dreamina-seedance-2.0`、`dreamina-seedance-2.0-fast`、`dreamina-seedance-2.0-mini`、`dreamina-seedance-2.5`、`dreamina-seedance-2.5-flash`。
3. Seedance 2.0 系列支持 4–15 秒，2.5 系列支持 4–30 秒，均支持自动时长；默认 5 秒，分辨率和比例预设为 720p、16:9，支持文生视频和多图参考。组合参考模式的本地能力预设为最多 9 张图片、1 段音频和 1 段视频；具体组合仍由上游校验。
4. 视频专属的其他参数通过 `other.metadata` 透传，例如 `seed`、`camera_fixed`、`return_last_frame`。公共时长、分辨率和比例优先采用节点的对应字段。接口未定义生成音频开关参数，因此不会发送该字段。实际支持范围以 OpenCC 对应渠道为准。

提交和查询使用 `POST /v1/videos` 与 `GET /v1/videos/{task_id}`。请求中的参考图放在顶层 `images` 数组，时长、分辨率和比例放在 `metadata.duration`、`metadata.resolution`、`metadata.aspect_ratio` 和 `metadata.ratio`。水印字段不发送。音频和视频参考仍按 `metadata.content` 传入，格式适用于 DoubaoVideo 渠道。图片和音频可使用 Data URL，视频仅接受 HTTP/HTTPS 或已注册的 `asset://` 素材地址，本地视频会在提交前提示用户改用受支持的地址。节点使用参考图片模式。任务完成后通过 `GET /v1/videos/{task_id}/content` 下载视频。

接单后立即通过现有任务机制保存任务 ID，以 `GET /v1/videos/{task_id}` 每 5 秒查询。每轮等待最多 30 分钟，等待中断、查询异常或下载失败后，可通过现有任务恢复入口继续查询原任务。明确失败会记录任务 ID、错误码和脱敏错误。提交请求不自动重试。

查询兼容文档中的直接任务对象及实际接口的 `{ code: "success", data: ... }` 包装，识别 `IN_PROGRESS`、`SUCCESS`、`FAILURE` 等状态。完成后从 `metadata.url` 或 `result_url` 下载成片，API Key 仅发往 `https://apiopencc.com` 同源地址，跨域重定向使用目标 URL 自带的授权信息。沿用本地单文件 100 MB 限制。

## API Key

文本与媒体的 Key 分别通过现有设置界面保存，可使用同一把 Key；不需要配置环境变量。沿用项目的服务端设置存储，源码和默认配置不含 Key。请勿分享包含真实 Key 的设置文件或供应商导出文件。

类型检查与构建用于验证代码集成；实际模型权限、计费以及图片和视频结果需要用户配置有效 Key 后，通过现有模型调试界面验证。
