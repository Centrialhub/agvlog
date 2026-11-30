import {useCallback,useEffect,useRef,useState} from 'react';

export function useChatNotificationSound(){
 const context=useRef<AudioContext|null>(null);
 const [ready,setReady]=useState(false),[muted,setMuted]=useState(false);
 const alive=useRef(true);
 const enable=useCallback(async()=>{
  try{
   if(!window.AudioContext)return false;
   const audio=context.current??(context.current=new AudioContext());
   if(audio.state!=='running')await audio.resume();
   const running=audio.state==='running';
   if(alive.current){setReady(running);setMuted(false);}return running;
  }catch{if(alive.current)setReady(false);return false;}
 },[]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;const audio=context.current;context.current=null;if(audio&&audio.state!=='closed')void audio.close().catch(()=>{});};},[]);
 useEffect(()=>{
  if(muted)return;
  const unlock=()=>{void enable();};
  document.addEventListener('pointerdown',unlock,{once:true});document.addEventListener('keydown',unlock,{once:true});
  return()=>{document.removeEventListener('pointerdown',unlock);document.removeEventListener('keydown',unlock);};
 },[enable,muted]);
 const play=useCallback(()=>{
  const audio=context.current;if(muted)return;
  if(!audio||audio.state!=='running'){setReady(false);return;}
  try{
   for(const [offset,frequency] of [[0,740],[0.18,990]]){
    const oscillator=audio.createOscillator(),gain=audio.createGain(),start=audio.currentTime+offset;
    oscillator.type='sine';oscillator.frequency.value=frequency;
    gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(0.12,start+0.015);gain.gain.exponentialRampToValueAtTime(0.001,start+0.16);
    oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(start);oscillator.stop(start+0.17);
   }
  }catch{setReady(false);}
 },[muted]);
 return {ready,muted,enable,play,mute:()=>setMuted(true)};
}
