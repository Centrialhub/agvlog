import {act,fireEvent,renderHook} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {useChatNotificationSound} from '@/hooks/useChatNotificationSound';
afterEach(()=>vi.unstubAllGlobals());
it('unlocks audio on a user gesture, plays two notes, honors mute and releases audio',async()=>{
 const start=vi.fn(),close=vi.fn().mockResolvedValue(undefined),resume=vi.fn().mockResolvedValue(undefined);
 class Audio {state='running';currentTime=0;destination={};resume=resume;close=close;
 createOscillator(){return {type:'sine',frequency:{value:0},connect:vi.fn(),start,stop:vi.fn()};}
 createGain(){return {gain:{setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn()};}}
 vi.stubGlobal('AudioContext',Audio);const {result,unmount}=renderHook(()=>useChatNotificationSound());
 await act(async()=>{fireEvent.pointerDown(document);});expect(result.current.ready).toBe(true);
 act(()=>result.current.play());expect(start).toHaveBeenCalledTimes(2);
 act(()=>result.current.mute());act(()=>result.current.play());expect(start).toHaveBeenCalledTimes(2);
 await act(async()=>{await result.current.enable();});act(()=>result.current.play());expect(start).toHaveBeenCalledTimes(4);
 unmount();expect(close).toHaveBeenCalledOnce();
});
it('keeps the visual flow usable when browser audio is unavailable',async()=>{
 vi.stubGlobal('AudioContext',undefined);const {result}=renderHook(()=>useChatNotificationSound());
 await act(async()=>{expect(await result.current.enable()).toBe(false);});act(()=>result.current.play());expect(result.current.ready).toBe(false);
});
