"""Agent-driven mini-app spec generation.

The model produces two structured payloads for the builder: a short plan and a
fully renderable app spec. Both are validated against an explicit contract so a
malformed generation can be repaired or rejected instead of reaching the runtime.
"""

import json
import logging
import re
from typing import Any, Dict, List

from fastapi import HTTPException
from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService

logger = logging.getLogger(__name__)

SPEC_MODEL = "gpt-5.5"

KINDS = ("loan", "savings", "generic")
INPUT_TYPES = ("number", "slider")
OUTPUT_FORMATS = ("currency", "number", "percent", "months")
CHART_MODES = ("balance", "sweep")
FUNCTIONS = (
    "min", "max", "abs", "round", "floor", "ceil", "sqrt", "pow",
    "clamp", "pct", "pmt", "fv", "fv_series",
)

# Variables the runtime derives in code for loan tools; formulas may reference them.
LOAN_VARS = {
    "payment", "monthly_payment", "total_interest", "total_payment", "months",
    "interest_saved", "payment_after_prepay", "months_saved", "balance_at_prepay",
}

IDENTIFIER = re.compile(r"^[a-z][a-z0-9_]{0,30}$")

PLAN_SYSTEM = """你是一个应用生成智能体，负责把用户的一句话需求拆解成一个可立即运行的小工具方案。
只输出一个 JSON 对象，不要输出任何解释文字或 Markdown 代码块。JSON 结构：
{
  "title": "8 个字以内的工具名称",
  "kind": "loan | savings | generic",
  "category": "2-4 个字的分类，如 房产金融 / 储蓄理财 / 生活计算",
  "summary": "一到两句说明这个工具帮用户算什么",
  "modules": ["需要包含的功能模块，3 到 5 条，每条 6-14 个字"],
  "notes": ["实现要点，2 到 3 条，每条不超过 20 个字"]
}
kind 的选择规则：涉及贷款、房贷、月供、提前还款的用 loan；涉及存款、复利、定投、收益率、养老规划的用 savings；其余计算类需求用 generic。"""

SPEC_SYSTEM = """你是一个小工具规格生成器。根据用户需求输出一个 JSON 规格，前端会用它渲染出可交互的计算器界面。
只输出一个 JSON 对象，不要输出任何解释文字或 Markdown 代码块。JSON 结构：
{
  "kind": "loan | savings | generic",
  "title": "工具名称，10 个字以内",
  "tagline": "一句话价值说明，18 个字以内",
  "icon": "一个 emoji",
  "category": "2-4 个字的分类",
  "currency": "¥",
  "inputs": [
    {
      "id": "snake_case 标识，只能用 a-z0-9_",
      "label": "输入项名称",
      "type": "number | slider",
      "default": 100,
      "min": 0,
      "max": 1000000,
      "step": 1,
      "unit": "元 或 % 或 年，可省略",
      "help": "可选的一句话说明"
    }
  ],
  "outputs": [
    {
      "id": "snake_case 标识",
      "label": "结果名称",
      "expr": "用输入项 id 组成的算术表达式",
      "format": "currency | number | percent | months",
      "decimals": 2,
      "emphasis": true,
      "hint": "可选的一句话解释"
    }
  ],
  "chart": {
    "mode": "balance | sweep",
    "title": "图表标题",
    "xLabel": "横轴名称",
    "yLabel": "纵轴名称",
    "xInput": "mode 为 sweep 时必填，填一个数值输入项的 id",
    "series": [{"label": "曲线名称", "expr": "表达式"}]
  },
  "loan": {
    "principalInput": "本金输入项 id",
    "rateInput": "年利率(%)输入项 id",
    "yearsInput": "年限输入项 id",
    "prepayAmountInput": "提前还款金额输入项 id",
    "prepayYearInput": "提前还款发生在第几年的输入项 id",
    "method": "equal_payment | equal_principal",
    "allowMethodToggle": true,
    "compareEarlyRepayment": true
  },
  "insights": ["2 到 3 条阅读提示，每条 12-24 个字"],
  "notes": "一句话说明计算口径"
}

规则：
1. inputs 数量 2 到 6 个，outputs 数量 2 到 5 个。所有 id 必须唯一，且必须是 a-z0-9_ 组合。
2. 你只负责写公式，绝不自己计算：expr 里不能出现你算好的结果数字，只能出现输入项 id、系统变量和公式本身需要的常数（如 100、12、单位换算系数）。所有数值都由程序按公式精确计算。
   expr 只能使用四则运算 + - * / %、乘方 ^、括号和以下内置函数：
   min, max, abs, round(x, 位数), floor, ceil, sqrt, pow, clamp(x, 下限, 上限), pct(数值, 百分比),
   pmt(本金, 年利率百分比, 期数月) 等额本息月供, fv(本金, 年利率百分比, 年数, 每年计息次数) 复利终值,
   fv_series(每月投入, 年利率百分比, 月数) 定投终值。能用内置函数表达的计算必须用内置函数，不要自己展开金融公式。
   变量只能引用 inputs 里真实存在的 id（以及 kind 为 loan 时的系统变量），不能引用 outputs 的 id。
3. kind 为 loan 时，loan 字段必填，其中引用的输入项 id 必须真实存在于 inputs；且系统会自动提供这些变量供 expr 使用：payment（月供）、total_interest（总利息）、total_payment（总还款）、months（期数）、interest_saved（提前还款节省利息）、payment_after_prepay（提前还款后月供）、months_saved（缩短月数）、balance_at_prepay（提前还款时剩余本金）。
4. kind 不为 loan 时，"loan" 必须为 null；chart.mode 为 sweep 时必须给出 xInput（数值型输入项 id）。
5. kind 为 loan 时 chart.mode 用 balance，series 给两条：{"label":"不提前还款","expr":"payment"} 与 {"label":"提前还款","expr":"payment_after_prepay"}。
6. 每个输入项必须有合理的 default、min、max、step，且 min < default < max。
7. 文案用简体中文，要具体，不要出现占位符或 "等等"。"""


def _extract_json(text: str) -> str:
    """Pull the first JSON object out of a model response."""
    trimmed = text.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", trimmed, re.DOTALL)
    if fenced:
        trimmed = fenced.group(1).strip()
    start = trimmed.find("{")
    end = trimmed.rfind("}")
    if start >= 0 and end > start:
        return trimmed[start : end + 1]
    return trimmed


def _loads(text: str) -> Dict[str, Any]:
    try:
        payload = json.loads(_extract_json(text))
    except json.JSONDecodeError as exc:
        raise ValueError(f"不是合法 JSON：{exc.msg}") from exc
    if not isinstance(payload, dict):
        raise ValueError("根节点必须是对象")
    return payload


def _text(value: Any, field: str, max_len: int = 200) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} 必须是非空字符串")
    cleaned = value.strip()
    return cleaned[:max_len]


def _number(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field} 必须是数字")
    return float(value)


class _ExprParser:
    """Grammar check for expressions shared with the frontend evaluator."""

    def __init__(self, source: str) -> None:
        self.tokens = self._tokenize(source)
        self.pos = 0
        self.names: set[str] = set()

    @staticmethod
    def _tokenize(source: str) -> List[str]:
        tokens: List[str] = []
        index = 0
        while index < len(source):
            char = source[index]
            if char.isspace():
                index += 1
            elif char.isdigit() or char == ".":
                match = re.match(r"\d*\.?\d+", source[index:])
                if not match:
                    raise ValueError("数字格式错误")
                tokens.append(match.group(0))
                index += len(match.group(0))
            elif char.isalpha() or char == "_":
                match = re.match(r"[A-Za-z_][A-Za-z0-9_]*", source[index:])
                assert match is not None
                tokens.append(match.group(0))
                index += len(match.group(0))
            elif char in "+-*/%^(),":
                tokens.append(char)
                index += 1
            else:
                raise ValueError(f"不支持的字符 {char!r}")
        if not tokens:
            raise ValueError("表达式为空")
        return tokens

    def peek(self) -> str | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def take(self) -> str:
        token = self.peek()
        if token is None:
            raise ValueError("表达式意外结束")
        self.pos += 1
        return token

    def parse(self) -> None:
        self.expression()
        if self.peek() is not None:
            raise ValueError(f"多余的内容 {self.peek()!r}")

    def expression(self) -> None:
        self.term()
        while self.peek() in ("+", "-"):
            self.take()
            self.term()

    def term(self) -> None:
        self.factor()
        while self.peek() in ("*", "/", "%"):
            self.take()
            self.factor()

    def factor(self) -> None:
        if self.peek() in ("+", "-"):
            self.take()
            self.factor()
            return
        self.primary()
        if self.peek() == "^":
            self.take()
            self.factor()

    def primary(self) -> None:
        token = self.take()
        if token == "(":
            self.expression()
            if self.take() != ")":
                raise ValueError("括号不匹配")
            return
        if re.fullmatch(r"\d*\.?\d+", token):
            return
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", token):
            if self.peek() == "(":
                if token not in FUNCTIONS:
                    raise ValueError(f"不支持的函数 {token}")
                self.take()
                self.expression()
                while self.peek() == ",":
                    self.take()
                    self.expression()
                if self.take() != ")":
                    raise ValueError("函数括号不匹配")
            else:
                self.names.add(token)
            return
        raise ValueError(f"意外的符号 {token!r}")


def _expression(value: Any, field: str, allowed: set[str]) -> str:
    source = _text(value, field, 400)
    parser = _ExprParser(source)
    parser.parse()
    unknown = sorted(parser.names - allowed)
    if unknown:
        raise ValueError(f"{field} 引用了不存在的变量：{', '.join(unknown)}")
    if not parser.names:
        raise ValueError(f"{field} 没有引用任何输入项，不能是写死的数值")
    return source


def validate_plan(payload: Dict[str, Any]) -> Dict[str, Any]:
    kind = payload.get("kind")
    if kind not in KINDS:
        raise ValueError("kind 取值不合法")
    modules = payload.get("modules")
    if not isinstance(modules, list) or not 1 <= len(modules) <= 6:
        raise ValueError("modules 需要 1 到 6 条")
    notes = payload.get("notes", [])
    if not isinstance(notes, list) or not all(isinstance(note, str) for note in notes):
        raise ValueError("notes 必须是字符串数组")
    return {
        "title": _text(payload.get("title"), "title", 40),
        "kind": kind,
        "category": _text(payload.get("category"), "category", 20),
        "summary": _text(payload.get("summary"), "summary", 160),
        "modules": [_text(item, "modules[]", 40) for item in modules],
        "notes": [_text(note, "notes[]", 60) for note in notes[:4]],
    }


def validate_spec(payload: Dict[str, Any]) -> Dict[str, Any]:
    kind = payload.get("kind")
    if kind not in KINDS:
        raise ValueError("kind 取值不合法")

    raw_inputs = payload.get("inputs")
    if not isinstance(raw_inputs, list) or not 2 <= len(raw_inputs) <= 6:
        raise ValueError("inputs 需要 2 到 6 项")

    inputs: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for index, item in enumerate(raw_inputs):
        if not isinstance(item, dict):
            raise ValueError(f"inputs[{index}] 必须是对象")
        identifier = _text(item.get("id"), f"inputs[{index}].id", 32)
        if not IDENTIFIER.match(identifier):
            raise ValueError(f"inputs[{index}].id 只能是小写字母数字下划线")
        if identifier in seen:
            raise ValueError(f"inputs 中 id 重复：{identifier}")
        seen.add(identifier)
        input_type = item.get("type", "number")
        if input_type not in INPUT_TYPES:
            raise ValueError(f"inputs[{index}].type 取值不合法")
        default = _number(item.get("default"), f"inputs[{index}].default")
        minimum = _number(item.get("min", 0), f"inputs[{index}].min")
        maximum = _number(item.get("max", max(default * 2, 100)), f"inputs[{index}].max")
        if maximum <= minimum:
            raise ValueError(f"inputs[{index}] 的 min 必须小于 max")
        default = min(max(default, minimum), maximum)
        step = _number(item.get("step", (maximum - minimum) / 100 or 1), f"inputs[{index}].step")
        inputs.append(
            {
                "id": identifier,
                "label": _text(item.get("label"), f"inputs[{index}].label", 30),
                "type": input_type,
                "default": round(default, 6),
                "min": round(minimum, 6),
                "max": round(maximum, 6),
                "step": abs(round(step, 6)) or 1,
                "unit": (item.get("unit") or "").strip()[:10] if isinstance(item.get("unit"), str) else "",
                "help": (item.get("help") or "").strip()[:80] if isinstance(item.get("help"), str) else "",
            }
        )

    allowed = set(seen) | (LOAN_VARS if kind == "loan" else set())

    raw_outputs = payload.get("outputs")
    if not isinstance(raw_outputs, list) or not 2 <= len(raw_outputs) <= 5:
        raise ValueError("outputs 需要 2 到 5 项")

    outputs: List[Dict[str, Any]] = []
    output_ids: set[str] = set()
    for index, item in enumerate(raw_outputs):
        if not isinstance(item, dict):
            raise ValueError(f"outputs[{index}] 必须是对象")
        identifier = _text(item.get("id", f"out_{index}"), f"outputs[{index}].id", 32)
        if not IDENTIFIER.match(identifier):
            raise ValueError(f"outputs[{index}].id 只能是小写字母数字下划线")
        if identifier in output_ids:
            raise ValueError(f"outputs 中 id 重复：{identifier}")
        output_ids.add(identifier)
        output_format = item.get("format", "number")
        if output_format not in OUTPUT_FORMATS:
            raise ValueError(f"outputs[{index}].format 取值不合法")
        decimals = item.get("decimals", 2)
        if isinstance(decimals, bool) or not isinstance(decimals, int) or not 0 <= decimals <= 4:
            decimals = 2
        outputs.append(
            {
                "id": identifier,
                "label": _text(item.get("label"), f"outputs[{index}].label", 30),
                "expr": _expression(item.get("expr"), f"outputs[{index}].expr", allowed),
                "format": output_format,
                "decimals": decimals,
                "emphasis": bool(item.get("emphasis", False)),
                "hint": (item.get("hint") or "").strip()[:80] if isinstance(item.get("hint"), str) else "",
            }
        )

    chart: Dict[str, Any] | None = None
    raw_chart = payload.get("chart")
    if isinstance(raw_chart, dict):
        mode = raw_chart.get("mode", "balance")
        if mode not in CHART_MODES:
            mode = "balance"
        series_raw = raw_chart.get("series")
        series: List[Dict[str, str]] = []
        if isinstance(series_raw, list):
            for index, item in enumerate(series_raw[:2]):
                if not isinstance(item, dict):
                    continue
                series.append(
                    {
                        "label": _text(item.get("label"), f"chart.series[{index}].label", 24),
                        "expr": _expression(item.get("expr"), f"chart.series[{index}].expr", allowed),
                    }
                )
        if series:
            x_input = raw_chart.get("xInput")
            chart = {
                "mode": mode,
                "title": (raw_chart.get("title") or "结果变化").strip()[:40],
                "xLabel": (raw_chart.get("xLabel") or "年份").strip()[:20],
                "yLabel": (raw_chart.get("yLabel") or "").strip()[:20],
                "xInput": x_input if isinstance(x_input, str) and x_input in seen else None,
                "series": series,
            }
            if chart["mode"] == "sweep" and not chart["xInput"]:
                sweep_candidates = [item for item in inputs if item["type"] in ("number", "slider")]
                chart["xInput"] = sweep_candidates[0]["id"] if sweep_candidates else None
                if not chart["xInput"]:
                    chart = None

    loan: Dict[str, Any] | None = None
    raw_loan = payload.get("loan")
    if kind == "loan":
        if not isinstance(raw_loan, dict):
            raise ValueError("kind 为 loan 时必须有 loan 字段")

        def require_input(field: str) -> str:
            value = raw_loan.get(field)
            if not isinstance(value, str) or value not in seen:
                raise ValueError(f"loan.{field} 必须是 inputs 中的 id")
            return value

        method = raw_loan.get("method", "equal_payment")
        if method not in ("equal_payment", "equal_principal"):
            method = "equal_payment"
        loan = {
            "principalInput": require_input("principalInput"),
            "rateInput": require_input("rateInput"),
            "yearsInput": require_input("yearsInput"),
            "prepayAmountInput": require_input("prepayAmountInput"),
            "prepayYearInput": require_input("prepayYearInput"),
            "method": method,
            "allowMethodToggle": bool(raw_loan.get("allowMethodToggle", True)),
            "compareEarlyRepayment": bool(raw_loan.get("compareEarlyRepayment", True)),
        }

    insights_raw = payload.get("insights", [])
    insights: List[str] = []
    if isinstance(insights_raw, list):
        for item in insights_raw[:4]:
            if isinstance(item, str) and item.strip():
                insights.append(item.strip()[:60])

    return {
        "version": 1,
        "kind": kind,
        "title": _text(payload.get("title"), "title", 40),
        "tagline": _text(payload.get("tagline"), "tagline", 60),
        "icon": (payload.get("icon") or "🧮").strip()[:8],
        "category": (payload.get("category") or "计算工具").strip()[:20],
        "currency": (payload.get("currency") or "¥").strip()[:4],
        "inputs": inputs,
        "outputs": outputs,
        "chart": chart,
        "loan": loan,
        "insights": insights,
        "notes": (payload.get("notes") or "").strip()[:160],
    }


async def _ask(system: str, user: str, max_tokens: int, temperature: float) -> str:
    service = AIHubService()
    request = GenTxtRequest(
        messages=[ChatMessage(role="system", content=system), ChatMessage(role="user", content=user)],
        model=SPEC_MODEL,
        temperature=temperature,
        max_tokens=max_tokens,
    )
    response = await service.gentxt(request)
    content = (response.content or "").strip()
    if not content:
        raise HTTPException(status_code=502, detail="AI 返回了空内容，请重试。")
    return content


async def _ask_validated(system: str, user: str, validator, max_tokens: int, temperature: float):
    raw = await _ask(system, user, max_tokens, temperature)
    try:
        return validator(_loads(raw))
    except ValueError as first_error:
        logger.warning("Model output failed validation: %s", first_error)
        repair_user = (
            f"上一次输出不符合约定，问题：{first_error}\n请修正后重新输出完整 JSON，只输出 JSON。\n原始输出：\n{raw[:6000]}"
        )
        repaired = await _ask(system, repair_user, max_tokens, 0.1)
        try:
            return validator(_loads(repaired))
        except ValueError as second_error:
            logger.error("Repair attempt failed: %s", second_error)
            raise HTTPException(status_code=502, detail=f"生成结果校验失败：{second_error}") from second_error


async def generate_plan(prompt: str) -> Dict[str, Any]:
    return await _ask_validated(PLAN_SYSTEM, prompt, validate_plan, max_tokens=1200, temperature=0.4)


async def generate_spec(
    prompt: str,
    plan: Dict[str, Any] | None = None,
    base_spec: Dict[str, Any] | None = None,
    instruction: str | None = None,
) -> Dict[str, Any]:
    parts = [f"用户需求：{prompt}"]
    if plan:
        parts.append(f"已确认的方案：{json.dumps(plan, ensure_ascii=False)}")
    if base_spec and instruction:
        parts.append(
            "这是在已有工具上做增量修改。请在保留原有结构与文案风格的前提下，只应用下面的修改要求，"
            "输出完整的新规格："
        )
        parts.append(f"修改要求：{instruction}")
        parts.append(f"现有规格：{json.dumps(base_spec, ensure_ascii=False)}")
    elif base_spec:
        parts.append(f"参考规格：{json.dumps(base_spec, ensure_ascii=False)}")
    spec = await _ask_validated(SPEC_SYSTEM, "\n".join(parts), validate_spec, max_tokens=6000, temperature=0.2)
    spec["model"] = SPEC_MODEL
    return spec
