"""Audited Chat Completions destinations. User input never controls a URL."""
import re
PROVIDERS={
 'deepseek':{'id':'deepseek','name':'DeepSeek官方','endpoint':'https://api.deepseek.com/chat/completions','defaultModel':'deepseek-v4-pro','models':['deepseek-v4-pro','deepseek-v4-flash'],'help':'仅使用DeepSeek官方开放平台密钥。'},
 'bigmodel':{'id':'bigmodel','name':'智谱 BigModel','endpoint':'https://open.bigmodel.cn/api/paas/v4/chat/completions','defaultModel':'glm-5.4','models':['glm-5.4'],'help':'使用BigModel标准API密钥；Coding Plan套餐密钥不适用于此入口。'},
 'qwen':{'id':'qwen','name':'阿里云百炼（北京）','endpoint':'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions','defaultModel':'qwen-plus','models':['qwen-plus','qwen-flash'],'help':'使用百炼北京地域的API密钥；其他地域密钥不可混用。'},
 'siliconflow':{'id':'siliconflow','name':'硅基流动（中国站）','endpoint':'https://api.siliconflow.cn/v1/chat/completions','defaultModel':'deepseek-ai/DeepSeek-V4-Flash','models':['deepseek-ai/DeepSeek-V4-Flash'],'help':'模型ID需包含平台要求的完整前缀；请核对模型是否支持工具调用。'},
}
def select_model(provider,model):
 if provider not in PROVIDERS:raise ValueError('不支持该服务商，请从网页列表选择。')
 if not isinstance(model,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._/:@-]{0,159}',model) or '://' in model:raise ValueError('模型ID格式异常，请填写服务商控制台中的完整模型ID。')
 return {'provider':provider,'model':model}
def catalog():return list(PROVIDERS.values())
