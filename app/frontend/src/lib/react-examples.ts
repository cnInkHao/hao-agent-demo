import type {AppSpec, Trial} from './spec.ts';

export const palette={accent:'#6544df',board:'#33265f',paper:'#f7f6fc'};
export function artifact(title:string,tagline:string,source:string,steps:Trial[],model='local-react',theme=palette):AppSpec{
  return {title,tagline,model,version:1,kind:'react',program:{source,steps,theme},category:'React 应用',icon:'◈',currency:'¥',inputs:[],outputs:[],chart:null,loan:null,notes:'',insights:[]};
}

const tasks=`function App(){
  const [state,save]=useProgress({items:[]});
  const [draft,setDraft]=useState('');
  const items=state.items;
  function add(){
    if(!draft.trim())return;
    save({items:[...items,{text:draft.trim(),done:false}]});setDraft('');
  }
  return <main><small>今日计划 · 已完成 {items.filter(t=>t.done).length} / {items.length}</small>
    <h1>我的待办</h1><div className="row"><input value={draft} placeholder="写下一件要做的事" onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)add()}}/><button onClick={add}>添加</button></div>
    {!items.length&&<p>还没有任务，输入后按回车添加。</p>}
    {items.map((t,i)=><div key={i} className="row card">
      <input type="checkbox" checked={t.done} aria-label="完成任务" onChange={()=>save({items:items.map((v,j)=>i===j?{...v,done:!v.done}:v)})}/>
      <span style={{flex:1,overflowWrap:'anywhere',textDecoration:t.done?'line-through':'none'}}>{t.text}</span>
      <button className="soft" onClick={()=>save({items:items.filter((_,j)=>i!==j)})}>删除</button>
    </div>)}
  </main>
}`;

export const game=`function slide(board,direction){
  const next=Array(16).fill(0);let gain=0;
  for(let line=0;line<4;line++){
    const indices=[0,1,2,3].map(i=>{
      const n=['Right','Down'].includes(direction)?3-i:i;
      return ['Left','Right'].includes(direction)?4*line+n:4*n+line;
    });
    const nums=indices.map(i=>board[i]).filter(Boolean);
    let out=0;
    for(let i=0;i<nums.length;i++){
      let v=nums[i];
      if(nums[i+1]===v){v*=2;gain+=v;i++}
      next[indices[out++]]=v;
    }
  }
  return {next,gain,changed:next.some((v,i)=>v!==board[i])};
}
function App(){
  const start={board:[0,2,2,0,0,0,0,0,0,0,0,0,0,0,0,0],score:0};
  const [state,save]=useProgress(start), touch=useRef(null);
  const dirs=['Left','Up','Down','Right'];
  function move(d){
    save(old=>{
      const {next,gain,changed}=slide(old.board,d);
      if(!changed)return old;
      const empty=next.map((v,i)=>v?-1:i).filter(i=>i>=0);
      next[empty[Math.floor(Math.random()*empty.length)]]=Math.random()<.9?2:4;
      return {board:next,score:old.score+gain};
    });
  }
  useEffect(()=>{
    const key=e=>{const d=e.key.slice(5);if(dirs.includes(d)){e.preventDefault();move(d)}};
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[]);
  const over=dirs.every(d=>!slide(state.board,d).changed);
  return <main style={{maxWidth:430}}><div className="row" style={{justifyContent:'space-between'}}>
    <div><small>得分 · {state.score}</small><h1 style={{margin:'4px 0'}}>星阶合并</h1></div><button onClick={()=>save(start)}>重新开始</button></div>
    <p>{over?'没有可移动的格子了':state.board.includes(2048)?'已点亮 2048，继续挑战！':'用方向键或滑动合并相同数字，点亮 2048'}</p>
    <div tabIndex={0} onPointerDown={e=>{touch.current=[e.clientX,e.clientY];e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.focus()}} onPointerUp={e=>{
      if(!touch.current)return;
      const x=e.clientX-touch.current[0],y=e.clientY-touch.current[1];touch.current=null;
      if(Math.max(Math.abs(x),Math.abs(y))>18)move(Math.abs(x)>Math.abs(y)?x>0?'Right':'Left':y>0?'Down':'Up');
    }} style={{touchAction:'none',userSelect:'none',display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8,background:'var(--board)',padding:12,borderRadius:22}}>
    {state.board.map((v,i)=><b key={i} style={{aspectRatio:'1',display:'grid',placeItems:'center',borderRadius:'28%',fontSize:'clamp(15px,5vw,26px)',background:v?'hsl('+(172+Math.log2(v)*23)%360+' 90% 83%)':'#ffffff22',color:'#251941'}}>{v||''}</b>)}
    </div><div className="row" style={{justifyContent:'center',marginTop:14}}>{dirs.map((d,i)=><button key={d} onClick={()=>move(d)}>{'←↑↓→'[i]}</button>)}</div></main>
}`;

export function example(prompt:string){
  if(/2048|数字合并|合并数字/.test(prompt))return artifact('星阶合并','滑动合并，挑战 2048',game,[{action:'key',value:'ArrowLeft'}]);
  if(/待办|任务清单|todo/i.test(prompt))return artifact('我的待办','记录任务与完成进度',tasks,[{action:'input',selector:'input',value:'整理书桌'},{action:'click',selector:'button'},{action:'click',selector:'[type=checkbox]'}]);
  return null;
}

const colors:Record<string,string>={深蓝:'#102d65',天蓝:'#0284c7',蓝:'#2563eb',紫:'#7c3aed',粉:'#db2777',橙:'#ea580c',红:'#dc2626',绿:'#15803d',黄:'#eab308',黑:'#171717',白:'#ffffff',灰:'#64748b'};
export function recolor(spec:AppSpec,text:string){
  const p=spec.program;
  if(!p||/增加|删除|并且|同时|添加|新增|移除/.test(text))return null;
  const name=Object.keys(colors).find(k=>text.includes(k));
  const value=text.match(/#[\da-f]{6}\b/i)?.[0]||colors[name??'']||(/换个颜色|改个颜色/.test(text)?(p.theme.accent===palette.accent?colors.绿:palette.accent):null);
  if(!value)return null;
  const key=/棋盘|面板/.test(text)?'board':/背景|底色/.test(text)?'paper':'accent';
  const theme={...p.theme,[key]:value};
  if(!/按钮|棋盘|面板|背景|底色/.test(text)&&p.source.includes('var(--board)'))theme.board=value;
  if(key==='board'&&!p.source.includes('var(--board)'))return null;
  if(key==='accent'&&!p.source.includes('var(--accent)')&&!p.source.includes('<button'))return null;
  return {...spec,program:{...p,theme}};
}
