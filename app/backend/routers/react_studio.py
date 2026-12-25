"""每次构建调用一次模型，并在受限 JS 上下文中验证生成组件。"""
from fastapi.responses import JSONResponse
from services.react_sandbox import verify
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

async def generate(model, system, data, result, tokens, *, game_source=False):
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
        if game_source:
            block = re.search(r'```(?:jsx|javascript|js|react)?[ \t]*\r?\n(.*?)(?:```|\Z)', text, re.I | re.S)
            source = (block.group(1) if block else text).strip()
            source = re.sub(r'\bexport\s+default\s+function\s+App', 'function App', source)
            if not re.search(r'(?:function\s+App\s*\(|(?:const|let|var)\s+App\s*=)',source):
                raise HTTPException(502, '模型未返回完整游戏组件，请仅输出 JSX')
            title = re.search(r'<h1[^>]*>([^<>{}]{1,60})</h1>',source)
            return Artifact(title=title.group(1) if title else '数字合并', tagline='方向键或滑动合并数字',
                            source=source, steps=[Action(action='key', value='ArrowLeft')])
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
    tasks = bool(re.search(r'待办|任务清单|任务管理|todo|to-do', data.prompt, re.I))
    kind = 'merge' if merge_game else 'tasks' if tasks else 'generic'
    contract += '\n服务端使用 React 测试渲染器。使用直接绑定的事件处理器、受控输入，不依赖真实 DOM 或计时器执行验收。每个选择器只使用 [data-test=英文标识]。不要使用浏览器原生弹窗。'
    if kind == 'tasks':
        contract += '\n验收契约：初始任务为空。受控文本 input 的 data-test 为 task-input，添加按钮 task-add，每行原生受控 checkbox 为 task-toggle，每行直接删除按钮 task-delete；新任务排在首位，勾选后默认仍可见。四个控件均须存在对应事件处理器。完整实现用户附加要求。'
    if kind == 'merge':
        contract += '\n验收契约：useProgress 的 board 为数字数组，score 为数值。初始第一行有两个相邻相同数字，第一次 ArrowLeft 必须合并并增加分数，重开可恢复初始布局。'
    model = 'claude-opus-5-5' if (merge_game or tasks) != data.alternate else 'deepseek-v4-flash'
    if merge_game:
        contract = ('按用户需求编写原创 React 18 数字合并游戏。只输出一个 ```jsx 代码块，不要元数据、测试步骤或解释。不要复刻现有游戏界面。'
                    '实现键盘和滑动、四方向移动、每块每步只合并一次、有效移动后随机添加数字、得分、结束和重开。保持代码紧凑。\n'
                    + SYSTEM.splitlines()[1] + '\n' + contract.splitlines()[-1] + ' 使用 useEffect 绑定 window 的 keydown。先写 function App()，逻辑用独立小函数。尽量在 4500 字符以内，不用动画，优先确保 JSX 括号匹配。若传入 error 和 source，请修复后输出完整组件。')
    artifact = await generate(model, contract, data, Artifact, 11000, game_source=merge_game)
    if kind == 'tasks':
        add = [Action(action='input', selector='[data-test=task-input]', value='验收任务7391'),
               Action(action='click', selector='[data-test=task-add]')]
        artifact.steps = [*add, Action(action='click', selector='[data-test=task-toggle]'),
                          Action(action='click', selector='[data-test=task-delete]'), *add]
    elif kind == 'merge':
        artifact.steps = [Action(action='key', value='ArrowLeft')]
    result = artifact.model_dump()
    try:
        checks = await asyncio.to_thread(verify, artifact.source, result['steps'], kind)
    except Exception as exc:
        reason = str(exc).splitlines()[0][:180] if str(exc) else '组件未通过行为检查'
        return JSONResponse({'failure': f'后端执行沙箱未通过：{reason}', 'source': artifact.source})
    return {**result, 'model': model, 'checks': checks}
