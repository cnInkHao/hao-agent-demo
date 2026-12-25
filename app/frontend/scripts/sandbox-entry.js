import React from 'react';
import {create, act} from 'react-test-renderer';
import {transform} from 'sucrase';

function requireResult(ok, message) {
  if (!ok) throw Error(message);
}

export function run(source, steps, kind) {
  const code = transform(source,{transforms:['jsx'],production:true}).code;
  let state;
  const listeners = new Set();
  const useProgress = seed => {
    const pair = React.useState(seed);
    state = pair[0];
    return pair;
  };
  const window = {
    addEventListener(type, fn) { if (type === 'keydown') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'keydown') listeners.delete(fn); },
    innerWidth:640, innerHeight:800,
  };
  const App = new Function('React','useProgress','window','document',
    `const {useState,useEffect,useRef,useMemo,useCallback}=React;\n${code}\nreturn App;`)(React,useProgress,window,window);
  let tree;
  act(()=>{ tree = create(React.createElement(App)); });
  const view = () => JSON.stringify(tree.toJSON());
  const data = () => JSON.stringify(state);
  const initial = data(), before = view();
  requireResult(state && typeof state === 'object' && tree.toJSON(), '缺少界面或持久化状态');
  function find(selector) {
    const match = selector.match(/^([\w-]+)?\[([\w-]+)=['"]?([^'"\]]+)['"]?\]$/);
    const node = tree.root.findAll(n => typeof n.type==='string' && (match ?
      (!match[1] || match[1]===n.type) && n.props[match[2]]===match[3] :
      selector.startsWith('#') ? n.props.id===selector.slice(1) : n.type===selector))[0];
    requireResult(node && !node.props.disabled,'找不到可用控件：'+selector);
    return node;
  }
  function perform({action,selector,value}) {
    act(()=>{
      const event = {preventDefault(){},stopPropagation(){},nativeEvent:{},key:value,code:value};
      if(action==='key') {
        requireResult(listeners.size,'没有注册方向键监听');
        [...listeners].forEach(fn=>fn(event));
        return;
      }
      const node = find(selector);
      const p = node.props;
      event.target = event.currentTarget = {...p, value:value || p.value || '', checked:!p.checked, focus(){}};
      if(action==='input') (p.onChange || p.onInput)(event);
      else if(p.type==='checkbox' && p.onChange) p.onChange(event);
      else if(p.onClick) p.onClick(event);
      else {
        let form=node.parent;
        while(form && form.type!=='form') form=form.parent;
        requireResult(form?.props.onSubmit,'按钮没有可执行的点击事件');
        form.props.onSubmit(event);
      }
    });
  }
  const checks=[];
  if (kind==='tasks') {
    const token='验收任务7391';
    const click = name => perform({action:'click',selector:`[data-test=${name}]`});
    perform({action:'input',selector:'[data-test=task-input]',value:token});
    click('task-add');
    requireResult(view().includes(token) && data().includes(token) && !find('[data-test=task-toggle]').props.checked,'新增任务未显示或未保存');
    checks.push('新增');
    const added=data();
    click('task-toggle');
    requireResult(find('[data-test=task-toggle]').props.checked && data()!==added && data().includes(token),'勾选未生效');
    checks.push('勾选');
    click('task-delete');
    requireResult(!view().includes(token) && !data().includes(token),'删除后仍有任务');
    checks.push('删除');
  } else if(kind==='merge') {
    const board = JSON.stringify(state.board), score = state.score;
    requireResult(Array.isArray(state.board) && Number.isFinite(score),'需持久化 board 和 score');
    perform({action:'key',value:'ArrowLeft'});
    requireResult(board!==JSON.stringify(state.board) && state.score>score && view()!==before,'初始棋盘向左必须能合并、加分且更新界面');
    checks.push('方向键合并','计分');
  } else {
    steps.forEach(perform);
    requireResult(data()!==initial && view()!==before,'操作未同时改变界面和业务状态');
    checks.push('交互','状态更新');
  }
  return JSON.stringify(checks);
}
