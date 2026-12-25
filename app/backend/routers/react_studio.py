"""每次构建只请求一次模型，生成代码必须先在后端隔离环境通过行为检查。"""
import asyncio
import json
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from routers.atoms import rate_limit, _model_error_detail
from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService
from services.react_sandbox import verify

router = APIRouter(prefix='/api/v1/studio', dependencies=[Depends(rate_limit)])


class Brief(BaseModel):
    prompt: str = Field(min_length=1, max_length=1200)


class Plan(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    summary: str = Field(min_length=1, max_length=400)
    checks: list[str] = Field(min_length=1, max_length=6)


class Action(BaseModel):
    action: Literal['click', 'input', 'key', 'swipe']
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


SYSTEM = '''按需求独立编写原创 React 18 中文单页应用，不能复制现有游戏界面或编造远程结果。仅输出完整 JSX 源码，不要解释、Markdown、导入导出或挂载代码。必须定义 function App()。全局可用 React、useState、useEffect、useMemo、useCallback、useRef。在 App 顶层调用一次 const [state,setState]=useProgress({...}) 持久化业务状态，纯 JSON 对象，setter 同 useState。兼容旧进度，不能在挂载时重置。若提供旧源码只修改指定内容；若有错误，修复后返回完整源码。
服务端测试渲染器没有真实 DOM，使用受控输入、直接绑定事件，不依赖计时器、弹窗、外部库、外部请求、浏览器存储、动态执行。优先实现功能，保持简洁，避免长样式和嵌套模板字符串。已有 main、.row、.card、.soft、button、input 基础样式，使用 var(--accent)、var(--board)、var(--paper) 和少量内联样式。'''
CONTRACTS = {
    'tasks': '''实现用户指定的清单及全部附加需求，初始为空。文本 input、添加按钮、每行原生受控 checkbox、直接删除按钮的 data-test 分别为 task-input、task-add、task-toggle、task-delete。新增后清空输入框，默认展示全部项目，勾选后仍可见。不要把测试数据写入组件。''',
    'packing': '''实现用户要求的清单和附加功能，按原需求命名项目及统计文案，初始为空。文本 input、添加按钮、每行原生受控 checkbox、直接删除按钮的 data-test 分别为 task-input、task-add、task-toggle、task-delete。新增后清空输入框，勾选后仍可见。单独用 <span data-test="remaining">显示未完成项的数字，不含单位。''',
    'merge': '''实现原创数字合并游戏，支持四向滑动和 useEffect 注册 window keydown、重开和结束。每步每块只合并一次，score 必须在原分数上累加每一对合并后的数值（例如2,2,4,4左移得到4,8并加12分），有效移动后随机补一个数字。useProgress 内 board 为数字数组（空格0），score 为数字。初始和重开时只有第一行两个相邻相同数字，分数为0，首次向左能合并并计分。棋盘元素 data-test="board"，设置 touchAction:"none"，直接绑定 onTouchStart 和 onTouchEnd，用 touches[0] 和 changedTouches[0] 的 clientX/clientY 判断方向。重开按钮 data-test="restart"，直接重开。逻辑拆分为小函数，先完成功能，不做动画。''',
    'generic': '''唯一例外：源码前先写一行 JSON 元数据 {"title":"中文标题","tagline":"简短说明","steps":[{"action":"click","selector":"[data-test=add]","value":""}]}，其余仅完整 JSX。steps 按实际应用提供 1 到 8 个操作，支持 click、input、key。使用单个 data-test 选择器；操作后界面和业务状态都必须改变。''',
}


def category(prompt: str) -> str:
    if re.search(r'2048|数字合并|合并数字|合成数字|数字合成|合并方块|数字方块合并|merge (?:numbers|tiles)', prompt, re.I) or (
            re.search(r'方向键|四向|滑动|上下左右', prompt) and re.search(r'合成|合并|相同.*翻倍', prompt)):
        return 'merge'
    checklist = re.search(r'清单|勾选|打勾|打钩|待办|任务管理|任务列表|to[- ]?do|checklist|task list|shopping list|packing list', prompt, re.I)
    if checklist and re.search(r'行李|打包|装箱|购物|采购|物品|未完成数|未完成.*数量|剩余|还剩|packing list|shopping list', prompt, re.I):
        return 'packing'
    if checklist and re.search(r'待办|任务|to[- ]?do|checklist|task list|勾选|打勾|打钩|完成|增删|添加|新增', prompt, re.I):
        return 'tasks'
    return 'generic'


async def generate(model: str, system: str, data: Brief, timeout: int) -> str:
    request = GenTxtRequest(
        model=model, max_tokens=12000 if isinstance(data, Request) else 1000,
        temperature=0.2, enable_thinking=False,
        messages=[ChatMessage(role='system', content=system),
                  ChatMessage(role='user', content=data.model_dump_json(exclude_none=True, exclude={'alternate'}))])
    try:
        response = await asyncio.wait_for(AIHubService().gentxt(request), timeout)
    except asyncio.TimeoutError as exc:
        raise HTTPException(504, '模型响应超时') from exc
    except Exception as exc:
        raise HTTPException(503, _model_error_detail(exc, '模型服务暂不可用')) from exc
    text = (response.content or '').strip()
    if not text:
        raise HTTPException(502, '模型响应为空，请重新生成完整源码')
    return text


def parse_artifact(text: str, data: Request, kind: str) -> Artifact:
    meta = {}
    if kind == 'generic' or text.startswith(('{', '```json')):
        meta, end = json.JSONDecoder(strict=False).raw_decode(text, text.index('{'))
        if not isinstance(meta, dict):
            raise ValueError('元数据不完整')
        text = meta.get('source') or text[end:].strip()
    if not isinstance(text, str):
        raise ValueError('缺少源码')
    # 忽略元数据尾部围栏，保留模板字符串和行内反引号。
    text = re.sub(r'^```\s*(?=```)', '', text.strip())
    source = re.sub(r'^```(?:jsx|javascript|js|tsx|react)?\s*', '', text, flags=re.I)
    source = re.split(r'(?m)^\s*```', source, maxsplit=1)[0].strip()
    source = re.sub(r'\bexport\s+default\s+function\s+App', 'function App', source)
    if not re.search(r'(?:function\s+App\s*\(|(?:const|let|var)\s+App\s*=)', source):
        raise ValueError('缺少 App 组件')
    if kind in ('tasks', 'packing'):
        add = [Action(action='input', selector='[data-test=task-input]', value='验收任务7391'),
               Action(action='click', selector='[data-test=task-add]')]
        toggle = Action(action='click', selector='[data-test=task-toggle]')
        steps = [*add, toggle, toggle, Action(action='click', selector='[data-test=task-delete]'), *add]
    elif kind == 'merge':
        steps = [Action(action='key', value='ArrowLeft'),
                 Action(action='click', selector='[data-test=restart]'),
                 Action(action='swipe', selector='[data-test=board]', value='ArrowLeft')]
    else:
        steps = meta.get('steps')
    heading = re.search(r'<h1[^>]*>([^<>{}]{1,60})</h1>', source)
    title = heading.group(1) if heading else data.plan.title if data.plan else data.prompt[:60]
    return Artifact(title=meta.get('title') or title, tagline=meta.get('tagline') or data.prompt[:180],
                    source=source, steps=steps)


@router.post('/plan')
async def plan(data: Brief):
    text = await generate('gpt-5.5', '分析单页应用需求，仅输出 JSON：title 中文标题，summary 一句摘要，checks 为 1 至 5 条具体操作验收行为。', data, 25)
    try:
        return Plan.model_validate_json(text[text.index('{'):text.rindex('}')+1])
    except ValueError as exc:
        raise HTTPException(502, '规划格式不完整') from exc


@router.post('/build')
async def build(data: Request):
    kind = category(data.prompt)
    model = 'gpt-5.5' if data.alternate else 'deepseek-v4-flash'
    text = await generate(model, SYSTEM + '\n' + CONTRACTS[kind], data, 85)
    try:
        artifact = parse_artifact(text, data, kind)
    except ValueError as exc:
        raise HTTPException(502, '模型未返回完整组件或验收信息') from exc
    result = artifact.model_dump()
    try:
        checks = await asyncio.to_thread(verify, artifact.source, result['steps'], kind)
    except Exception as exc:
        reason = str(exc).splitlines()[0][:180] if str(exc) else '组件未通过行为检查'
        return {'failure': f'后端执行沙箱未通过：{reason}', 'source': artifact.source}
    return {**result, 'model': model, 'checks': checks}
