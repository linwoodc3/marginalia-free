import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
const built=await esbuild.build({entryPoints:['src/ui/providerWatermark.ts'],bundle:true,write:false,platform:'node',format:'cjs'});
const module={exports:{}};new Function('module','exports',built.outputFiles[0].text)(module,module.exports);
const {providerWatermark:mark,WATERMARK_CHOICES}=module.exports;
const p=(baseUrl,id='custom')=>({id,baseUrl,models:[],displayName:id,apiKey:''});
test('CLI and official providers select their own marks',()=>{
 assert.equal(mark(p('','codex')),'openai');assert.equal(mark(p('','claude')),'anthropic');
 assert.equal(mark(p('https://api.openai.com/v1')),'openai');
 assert.equal(mark(p('https://api.anthropic.com')),'anthropic');
 assert.equal(mark(p('https://generativelanguage.googleapis.com/v1beta')),'gemini');
});
test('the watermark shows who made the model, on any server; local servers and services show their own mark otherwise',()=>{
 assert.equal(mark(p('http://localhost:11434'),'gpt-oss-20b'),'openai');
 assert.equal(mark(p('http://localhost:11434'),'llama3.1:8b'),'meta');
 assert.equal(mark(p('http://10.0.0.5:8000/v1'),'nvidia/Llama-3.1-Nemotron-70B-Instruct'),'nvidia');
 assert.equal(mark(p('http://gpu-box:8000/v1'),'Qwen/Qwen3-32B'),'qwen');
 assert.equal(mark(p('https://bedrock-mantle.us-east-1.api.aws/v1'),'anthropic.claude-sonnet-4'),'anthropic');
 assert.equal(mark(p('https://contoso.openai.azure.com/openai/v1'),'gpt-5'),'openai');
 assert.equal(mark(p('https://contoso.openai.azure.com/openai/v1'),'my-deployment'),'azure');
 assert.equal(mark(p('https://openrouter.ai/api/v1'),'deepseek/deepseek-r1'),'deepseek');
 assert.equal(mark(p('https://openrouter.ai/api/v1'),'some/new-model'),'openrouter');
 for(const [m,id] of [['gemma3:27b','google'],['mistral-large-latest','mistral'],['kimi-k2','moonshot'],['glm-4.6','zai'],['grok-4','xai'],['phi4','microsoft'],['granite3.3','ibm'],['command-r-plus','cohere'],['MiniMax-M2','minimax'],['ernie-4.5','baidu'],['doubao-pro','bytedance'],['hunyuan-large','tencent'],['sonar-pro','perplexity'],['jamba-large','ai21'],['amazon.nova-pro-v1','amazon']]) assert.equal(mark(p('https://proxy.example'),m),id,m);
 assert.equal(mark(p('http://127.0.0.1:1234/v1'),'custom'),'lmstudio');
 assert.equal(mark(p('http://[::1]:11434'),'custom'),'ollama');
 assert.equal(mark({...p('http://localhost:8000/v1'),displayName:'vLLM box'},'custom'),'vllm');
 assert.equal(mark(p('http://localhost:9999/v1'),'custom'),'local');
 assert.equal(mark(p('https://api.mistral.ai/v1'),'custom'),'mistral');
 assert.equal(mark({...p('https://my-model.example/v1'),apiType:'openai-completions'},'custom-model'),'marginalia');
 assert.equal(mark(p('https://proxy.example'),'anthropic/claude-sonnet-4'),'anthropic');
 assert.equal(mark(p('https://proxy.example'),'google/gemini-2.5-pro'),'gemini');
 assert.equal(mark(p('http://localhost:8080'),'llama.cpp-model'),'llamacpp');
 assert.equal(mark(null),'marginalia');
});
test('manual choice and hidden override provider detection',()=>{
 for(const choice of WATERMARK_CHOICES.filter(c=>c.id!=='auto')) assert.equal(mark(p('https://api.openai.com'),'gpt-5',choice.id),choice.id);
 assert.equal(mark(null,'','invalid'),'marginalia');
});
test('real model ids map to their maker, derivatives included',()=>{
 const table={
  openai:['gpt-5','gpt-5-mini','gpt-4.1','gpt-4o-mini','o3','o4-mini','o1-preview','chatgpt-4o-latest','gpt-oss:20b','openai/gpt-oss-120b','codex-mini-latest','text-embedding-3-large','whisper-1','gpt-image-1','dall-e-3','tts-1'],
  anthropic:['claude-opus-4-1','claude-sonnet-4-5','claude-3-5-haiku-latest','anthropic.claude-3-7-sonnet-20250219-v1:0','anthropic/claude-sonnet-4'],
  gemini:['gemini-2.5-pro','gemini-2.5-flash-lite','models/gemini-2.0-flash','google/gemini-2.5-flash','learnlm-2.0-flash'],
  google:['gemma3:27b','gemma-3n-e4b-it','google/gemma-3-12b-it','codegemma:7b','medgemma-27b','paligemma2','shieldgemma:9b'],
  meta:['llama3.1:8b','llama3.3:70b','meta-llama/Llama-4-Maverick-17B-128E-Instruct','Llama-4-Scout','codellama:13b','llama-guard3:8b','meta.llama3-1-70b-instruct-v1:0','lmstudio-community/Meta-Llama-3.1-8B-Instruct-GGUF','hf.co/bartowski/Llama-3.2-3B-Instruct-GGUF'],
  nvidia:['nvidia/llama-3.3-nemotron-super-49b-v1','nemotron-mini','Llama-3.1-Nemotron-70B-Instruct','nvidia/nv-embed-v2'],
  mistral:['mistral-large-latest','mistral:7b','mixtral:8x7b','codestral-latest','magistral-medium','ministral-8b','devstral-small','pixtral-12b','mistral-nemo','open-mistral-nemo','mistralai/Mistral-Small-3.2-24B-Instruct-2506','voxtral-mini'],
  deepseek:['deepseek-chat','deepseek-reasoner','deepseek-r1:14b','deepseek-ai/DeepSeek-V3.1','deepseek-coder-v2','DeepSeek-R1-Distill-Llama-70B','deepseek-r1-distill-qwen-32b'],
  qwen:['qwen3:32b','qwen2.5-coder:7b','Qwen/Qwen3-235B-A22B','qwq:32b','qvq-max','qwen-max','qwen3-coder-plus'],
  moonshot:['kimi-k2','moonshotai/Kimi-K2-Instruct','moonshot-v1-8k','kimi-latest'],
  minimax:['MiniMax-M2','minimax/minimax-m1','abab6.5s-chat'],
  zai:['glm-4.6','glm-4.5-air','zai-org/GLM-4.5','THUDM/glm-4-9b-chat','chatglm3-6b','codegeex4'],
  tencent:['hunyuan-turbos','tencent/Hunyuan-A13B-Instruct'],
  bytedance:['doubao-seed-1.6','doubao-1.5-pro-32k','ByteDance-Seed/Seed-OSS-36B-Instruct','ui-tars-1.5-7b'],
  baidu:['ernie-4.5-turbo-128k','baidu/ERNIE-4.5-300B-A47B'],
  perplexity:['sonar','sonar-pro','sonar-reasoning-pro','r1-1776'],
  cohere:['command-a-03-2025','command-r-plus','command-r7b','c4ai-command-r-plus','aya-expanse:32b','embed-english-v3.0','rerank-v3.5','command-r'],
  xai:['grok-4','grok-3-mini','grok-code-fast-1','x-ai/grok-4'],
  microsoft:['phi4','phi-4-mini-instruct','phi3.5','microsoft/Phi-4-reasoning','wizardlm2:7b','orca-mini','MAI-DS-R1'],
  ibm:['granite3.3:8b','ibm-granite/granite-3.3-8b-instruct','granite-embedding'],
  ai21:['jamba-large','jamba-mini','ai21-jamba-1.5-large'],
  amazon:['amazon.nova-pro-v1:0','amazon.titan-embed-text-v2:0','nova-lite'],
  nous:['hermes3:8b','NousResearch/Hermes-3-Llama-3.1-70B','openhermes'],
  allenai:['olmo2:13b','allenai/OLMo-2-1124-13B-Instruct','tulu3','molmo-7b'],
  yi:['yi:34b','01-ai/Yi-1.5-34B-Chat','yi-coder:9b'],
  liquid:['lfm2-1.2b','liquid/lfm-40b'],
  tii:['falcon3:10b','tiiuae/Falcon3-7B-Instruct'],
  snowflake:['snowflake-arctic-embed','arctic-text2sql'],
  databricks:['dbrx-instruct','databricks/dbrx-instruct'],
  upstage:['solar-pro','solar:10.7b'],
  lg:['exaone3.5:7.8b','LGAI-EXAONE/EXAONE-4.0-32B'],
  stepfun:['step-3','stepfun-ai/step3'],
  internlm:['internlm2.5','OpenGVLab/InternVL3-8B'],
  reka:['reka-flash-3','reka-core'],
 };
 const wrong=[];
 for(const [id,models] of Object.entries(table)) for(const m of models){const got=mark(p('https://proxy.example'),m);if(got!==id)wrong.push(`${m} → ${got}, expected ${id}`);}
 assert.deepEqual(wrong,[]);
 for(const m of ['tinyllama','llava:7b','custom-model','my-finetune']) assert.equal(mark(p('https://proxy.example'),m),'marginalia',m);
});
