import React from 'react';
import {create, act} from 'react-test-renderer';
import {transform} from 'sucrase';

function requireResult(ok, message) {
  if (!ok) throw Error(message);
}

export function run(source, steps, kind) {
  const code = transform(source,{transforms:['jsx'],production:true}).code;
  let state, restored;
  const listeners = new Set();
  const useProgress = seed => {
    const pair = React.useState(restored ?? seed);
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
      if(action==='touchStart' || action==='touchEnd') {
        const start=action==='touchStart';
        const point={clientX:value[0],clientY:value[1],pageX:value[0],pageY:value[1]};
        event.changedTouches=[point];
        event.touches=start?[point]:[];
        event.nativeEvent={touches:event.touches,changedTouches:event.changedTouches};
        const handler=start?p.onTouchStart:p.onTouchEnd;
        requireResult(handler,'棋盘未绑定触摸开始或结束事件');
        handler(event);
      } else if(action==='input') (p.onChange || p.onInput)(event);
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
  if (kind==='tasks' || kind==='packing') {
    const remaining = expected => {
      if (kind==='packing') requireResult(find('[data-test=remaining]').children.join('').trim()===String(expected),'未完成数量不正确');
    };
    remaining(0);
    const token='验收任务7391';
    const click = name => perform({action:'click',selector:`[data-test=${name}]`});
    const add = value => {
      perform({action:'input',selector:'[data-test=task-input]',value});
      click('task-add');
      requireResult(!find('[data-test=task-input]').props.value,'新增后未清空输入框');
    };
    add(token);
    requireResult(view().includes(token) && data().includes(token) && !find('[data-test=task-toggle]').props.checked,'新增任务未显示或未保存');
    remaining(1);
    checks.push('新增');
    const added=data();
    click('task-toggle');
    requireResult(find('[data-test=task-toggle]').props.checked && data()!==added && data().includes(token),'勾选未生效');
    remaining(0);
    checks.push('勾选');
    const marked=data();
    click('task-toggle');
    requireResult(!find('[data-test=task-toggle]').props.checked && data()!==marked,'取消勾选未生效');
    remaining(1);
    checks.push('取消勾选');
    add('第二项852');
    remaining(2);
    const labels=['第二项852',token];
    const first=tree.root.findAll(n=>typeof n.type==='string' && n.props['data-test']==='task-delete');
    requireResult(first.length===2,'需要两条独立记录');
    click('task-delete');
    const kept=labels.filter(label=>view().includes(label) && data().includes(label));
    requireResult(kept.length===1 && labels.some(label=>!data().includes(label) && !view().includes(label)),'删除应仅移除一条记录');
    remaining(1);
    click('task-delete');
    requireResult(labels.every(label=>!view().includes(label) && !data().includes(label)),'删除后仍有任务');
    remaining(0);
    checks.push('删除');
    if(kind==='packing') checks.push('未完成计数');
  } else if(kind==='merge') {
    const score = state.score;
    requireResult(Array.isArray(state.board) && Number.isFinite(score),'需持久化 board 和 score');
    const board=state.board.flat();
    const side=Math.sqrt(board.length);
    const tiles=board.filter(Boolean);
    requireResult(Number.isInteger(side) && side>=2 && score===0 && tiles.length===2 && tiles[0]===tiles[1] && tiles[0]>0,'起始棋盘必须有两个相同数字且分数为零');
    const unit=tiles[0];
    const selector='[data-test=board]';
    const rendered=()=>JSON.stringify(find(selector).toJSON?.() ?? find(selector).children.map(function text(n){return typeof n==='string'?n:n.children.map(text)}));
    function checkMove(direction,dx,dy,touch){
      const input=state.board.flat();
      const expected=Array(input.length).fill(0);
      const previous=rendered();
      let total=state.score;
      for(let line=0;line<side;line++){
        const indexes=Array.from({length:side},(_,i)=>dx ? line*side+i : i*side+line);
        if(dx>0 || dy>0) indexes.reverse();
        const row=indexes.map(i=>input[i]).filter(Boolean);
        let next=0;
        for(let j=0;j<row.length;j++){
          let value=row[j];
          if(value===row[j+1]) { value*=2; total+=value; j++; }
          expected[indexes[next++]]=value;
        }
      }
      if(touch){
        perform({action:'touchStart',selector,value:[150,150]});
        perform({action:'touchEnd',selector,value:[150+100*dx,150+100*dy]});
      } else perform({action:'key',value:direction});
      const label=(touch?'滑动':'方向键')+direction;
      const after=state.board.flat();
      const changes=after.filter((v,i)=>v!==expected[i]);
      requireResult(state.score===total && total>0,label+'计分应为'+total+'，实际为'+state.score+'，需在原分数上累加所有合并值');
      requireResult(previous!==rendered(),label+'棋盘未更新，请在 data-test="board" 内渲染数字');
      requireResult(after.length===input.length && changes.length===1 && [unit,unit*2].includes(changes[0]) && expected.every((v,i)=>!v || after[i]===v),label+'合并位置或新增数字错误');
    }
    checkMove('ArrowLeft',-1,0,false);
    perform({action:'click',selector:'[data-test=restart]'});
    const reset=state.board.flat();
    requireResult(state.score===0 && reset.length===board.length && reset.filter(Boolean).length===2 && reset.some((v,i)=>i<side-1 && v===unit && reset[i+1]===unit),'重开未恢复初始局面');
    for(const [direction,dx,dy] of [['ArrowLeft',-1,0],['ArrowRight',1,0],['ArrowUp',0,-1],['ArrowDown',0,1]]){
      for(const touch of [false,true]){
        act(()=>tree.unmount());
        listeners.clear();
        restored=JSON.parse(initial);
        const sample=board.map(()=>0);
        for(let i=0;i<Math.min(4,side);i++)sample[dx?i:i*side]=i<2?unit:2*unit;
        restored.board=Array.isArray(restored.board[0]) ? Array.from({length:side},(_,i)=>sample.slice(i*side,(i+1)*side)) : sample;
        restored.score=8;
        act(()=>{tree=create(React.createElement(App));});
        requireResult(state.score===8 && state.board.flat().join()===sample.join(),'未正确恢复棋局');
        checkMove(direction,dx,dy,touch);
      }
    }
    checks.push('四向按键合并','四向滑动','计分','新增数字','重开','棋局恢复');
  } else {
    steps.forEach(perform);
    requireResult(data()!==initial && view()!==before,'操作未同时改变界面和业务状态');
    checks.push('交互','状态更新');
  }
  return JSON.stringify(checks);
}
