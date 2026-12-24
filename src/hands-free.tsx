import {flushSync} from 'react-dom'
import {useEffect,useRef,useState} from 'react'
import {command} from './voice'

type Recognition={
  continuous:boolean;lang:string;interimResults:boolean;start():void;abort():void
  onresult:(e:{resultIndex:number;results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void
  onend:()=>void;onerror:(e:{error:string})=>void;onstart:()=>void
}
type Engine=new()=>Recognition
const browser=window as Window & {SpeechRecognition?:Engine;webkitSpeechRecognition?:Engine}
const Engine=browser.SpeechRecognition??browser.webkitSpeechRecognition

export function HandsFree({run,onEnable}:{onEnable:()=>void;run:(value:ReturnType<typeof command>)=>string}){
  const latest=useRef(run)
  latest.current=run
  const [enabled,setEnabled]=useState(false)
  const [status,setStatus]=useState('')
  const [feedback,setFeedback]=useState({id:0,text:''})
  const cleanup=useRef(()=>{})
  useEffect(()=>()=>cleanup.current(),[])
  if(!Engine)return <small>Voice controls unavailable here. Try opening Cook Mode in Safari.</small>
  function listen(){
    if(!Engine)return
    onEnable()
    let rec:Recognition
    try{rec=new Engine()}catch{setStatus('Microphone unavailable. Use the step buttons.');return}
    let active=true, retries=0, timeout=0
    const hidden=()=>{if(document.hidden)stop('Voice off while away.')}
    function stop(reason='Voice off.'){
      if(!active)return
      cleanup.current()
      setEnabled(false);setStatus(reason);setFeedback({id:0,text:''})
    }
    cleanup.current=()=>{
      active=false
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange',hidden)
      try{rec.abort()}catch{/* already stopped */}
    }
    rec.lang='en-US';rec.continuous=true;rec.interimResults=false
    rec.onresult=e=>{
      if(!active)return
      retries=0
      for(let i=e.resultIndex;i<e.results.length;i++){
        if(!e.results[i].isFinal)continue
        const action=command(e.results[i][0].transcript)
        if(action==='stop'){stop();return}
        let text=''
        // Commit each step before a second command in the same recognition batch.
        flushSync(()=>{text=latest.current(action)})
        setFeedback(old=>({id:old.id+1,text}))
      }
    }
    rec.onerror=e=>{
      if(e.error!=='no-speech')stop('Voice stopped. Check microphone and speech permissions or use the buttons.')
    }
    rec.onstart=()=>{if(active)setStatus('Listening…')}
    function start(){
      if(!active)return
      try{rec.start()}catch{stop('Voice unavailable. Try again or use the buttons.')}
    }
    rec.onend=()=>{
      if(!active)return
      if(++retries>6)return stop('Voice paused after inactivity.')
      timeout=window.setTimeout(start,400)
    }
    document.addEventListener('visibilitychange',hidden)
    setEnabled(true);setStatus('Starting…');start()
  }
  return <div className="hands-free">
    <button type="button" className="secondary" aria-pressed={enabled} onClick={()=>{if(enabled){cleanup.current();setEnabled(false);setStatus('Voice off.');setFeedback({id:0,text:''})}else listen()}}>
      {enabled?'Stop listening':'Enable voice controls'}
    </button>
    {status && <small>{status}</small>}
    <div role="status" aria-atomic="true"><span key={feedback.id}>{feedback.text}</span></div>
    {enabled?<small>Say “next step”, “go back”, “repeat”, “start a timer”, “set a five minute timer” or “stop listening”. Repeat shows the step here and announces it to screen readers.</small>
      :<small>Your browser may send audio to its speech service. The cookbook doesn’t save audio.</small>}
  </div>
}
