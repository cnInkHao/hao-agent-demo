"""在无宿主接口的独立 JS 上下文中编译 JSX、渲染并执行行为断言。"""
import json
from functools import lru_cache
from pathlib import Path

import quickjs


@lru_cache(maxsize=1)
def _bundle():
    return Path(__file__).with_name('react_runner.js').read_text(encoding='utf-8')


def verify(source: str, steps: list, kind: str) -> list[str]:
    ctx = quickjs.Context()
    ctx.set_memory_limit(64 * 1024 * 1024)
    ctx.set_max_stack_size(1024 * 1024)
    ctx.set_time_limit(2.0)
    ctx.eval('''const console={log(){},warn(){},error(){},info(){}};
              const setTimeout=()=>0,clearTimeout=()=>{},setInterval=setTimeout,clearInterval=clearTimeout;
              const process={env:{NODE_ENV:'development'}};''')
    ctx.eval(_bundle())
    args = json.dumps([source, steps, kind], ensure_ascii=True, allow_nan=False)
    result = ctx.eval('Runner.run(...' + args + ')')
    return json.loads(result)
