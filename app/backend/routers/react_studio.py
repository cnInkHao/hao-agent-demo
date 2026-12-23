"""单页应用生成：每个请求只调用一次模型，不在服务端执行生成代码。"""
import asyncio
import json
import re
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ValidationError
from routers.atoms import rate_limit, _model_error_detail
from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService

router = APIRouter(prefix='/api/v1/studio', dependencies=[Depends(rate_limit)])

class Brief(BaseModel):
    prompt: str = Field(min_length=1, max_length=1200)

class Plan(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    summary: str = Field(min_length=1, max_length=400)
    checks: list[str] = Field(min_length=1, max_length=6)

class Action(BaseModel):
    action: Literal['click', 'input', 'key']
    selector: str = Field(default='', max_length=120)
    value: str = Field(default='', max_length=120)

class Artifact(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    tagline: str = Field(max_length=180)
    source: str = Field(min_length=40, max_length=60000)
    steps: list[Action] = Field(min_length=1, max_length=8)

class Request(Brief):
    alternate: bool = False
    plan: Plan | None = None
    source: str = Field(default='', max_length=60000)
    instruction: str = Field(default='', max_length=600)
    error: str = Field(default='', max_length=1200)

SYSTEM = '''你是单页应用工程师。仅输出合法 JSON 对象，字段 title(中文短标题)、tagline(中文短描述)、source(完整 JSX 字符串)、steps(验收操作数组)。按实际需求从零编写可操作、有精致响应式布局的原创 React 18 应用，不要替换为计算器，不复制商业游戏、美术、角色或品牌。数字合并游戏使用原创视觉与命名，实现方向键与滑动、连续合并计分、随机新块、结束重玩。待办需新增勾选删除。所有数值用代码实时计算，处理非法输入。严禁编造远程服务结果。
source 必须定义 function App(){...}，无 import/export/挂载代码。可用全局 React、useState、useEffect、useRef、useMemo、useCallback。必须在 App 顶层调用一次 const [state,setState]=useProgress({ ...初始值 })，持久化所有业务状态，值为纯 JSON 对象，setter 同 useState，兼容历史状态，不要挂载时重置。编辑或修复时在已有源码上改，保留原状态字段、功能和主题。只用内联样式或 style 标签，主按钮和重点用 var(--accent)，棋盘或主面板背景用 var(--board)，页面用 var(--paper)，中文界面。禁止外部请求、链接、依赖、存储、嵌套框架、弹窗、动态执行代码和无限循环。仅用本地 DOM、计时器和 React。不要用 Tailwind。
steps 为可重复的真实交互测试，从初始状态开始，最后必须让业务状态和界面都改变。使用带 data-test 的选择器，操作格式 {"action":"click","selector":"[data-test=add]","value":""} 或 input(文本框填值)、key(向 window 发送方向键，selector 为空)。不能依赖等待定时器或手工操作。仅返回 JSON，不用 Markdown。'''

async def generate(model, system, data, result, tokens):
    try:
        response = await asyncio.wait_for(AIHubService().gentxt(GenTxtRequest(
            model=model, max_tokens=tokens, temperature=0.25,
            messages=[ChatMessage(role='system', content=system),
                      ChatMessage(role='user', content=data.model_dump_json(exclude_none=True, exclude={'alternate'}))])),
            timeout=25 if result is Plan else 165)
    except asyncio.TimeoutError as exc:
        raise HTTPException(504, '模型响应超时') from exc
    except Exception as exc:
        raise HTTPException(503, _model_error_detail(exc, '模型服务暂不可用')) from exc
    text = response.content or ''
    try:
        if result is Artifact:
            start = text.index('{')
            meta, end = json.JSONDecoder(strict=False).raw_decode(text, start)
            if not isinstance(meta, dict):
                raise ValueError('缺少应用元数据')
            if not meta.get('source'):
                tail = text[end:].strip()
                block = re.search(r'```(?:jsx|javascript|js|tsx|react)[ \t]*\r?\n(.*?)(?:```|\Z)', tail, re.I | re.S)
                meta['source'] = (block.group(1) if block else tail.strip('`')).strip()
            for step in meta.get('steps') or []:
                if isinstance(step, dict) and step.get('action') in ('key', 'keydown'):
                    step.update(action='key', selector='', value=step.get('value') or step.get('key') or '')
            return Artifact.model_validate(meta)
        return result.model_validate(json.loads(text[text.index('{'):text.rindex('}')+1], strict=False))
    except (ValueError, ValidationError) as exc:
        raise HTTPException(502, '模型返回的应用格式不完整') from exc

@router.post('/plan')
async def plan(data: Brief):
    return await generate('gpt-5.5', '分析任意单页应用需求，仅输出 JSON：title 中文标题，summary 一句摘要，checks 为 1 至 5 条可通过具体操作验证的中文行为，不限制应用类型。', data, Plan, 1000)

@router.post('/build')
async def build(data: Request):
    contract = SYSTEM.replace('仅输出合法 JSON 对象', '先输出一行 JSON 元数据').replace('source(完整 JSX 字符串)、', '').replace('仅返回 JSON，不用 Markdown。','元数据之后必须另起一行输出 ```jsx 代码块，内含完整 source 源码，不要转义。')
    contract += '\n元数据不要加代码围栏。优先简洁完整的实现，不写解释。已有 main、.row、.card、.soft 和表单基础样式。数字合并的初始布局须确保首个测试方向可移动，监听 window 的 keydown。待办测试使用受控输入并点击添加，保留新增项。'
    merge_game = bool(re.search(r'2048|数字合并|合并数字', data.prompt))
    model = 'claude-opus-5-5' if merge_game != data.alternate else 'deepseek-v4-flash'
    artifact = await generate(model, contract, data, Artifact, 11000)
    return {**artifact.model_dump(), 'model': model}
