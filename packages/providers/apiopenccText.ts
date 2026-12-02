export default {
  id: "apiopencc",
  label: "APIOpenCC",
  version: "1.0.0",
  apiUrl: "https://apiopencc.com/v1",
  protocol: "openai-completions",
  readme: "填写自己的 APIOpenCC API Key，自动获取当前密钥可用的模型。文本请求使用 OpenAI 兼容接口；请在添加后保留需要的文本模型，图像模型请到媒体模型设置中配置。",
  rules: [{
    type: "input", field: "apiKey", title: "API Key", value: "",
    props: { type: "password", showPassword: true, autocomplete: "off" },
    validate: [{ required: true, message: "请填写 APIOpenCC API Key", trigger: "blur" }],
  }],
  models: [],
};
