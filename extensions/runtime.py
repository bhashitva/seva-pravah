"""One bounded, resumable WebAssembly instance; no WASI or ambient capabilities."""
import json
from pathlib import Path
import threading
import time
import weakref
import wasmtime

WASM=Path(__file__).resolve().parents[1]/'public'/'vedic-runtime.wasm'
_lock=threading.Lock()
_engine=None
_module=None

def _compiled():
    global _engine,_module
    with _lock:
        if _engine is None:
            config=wasmtime.Config();config.consume_fuel=True;config.epoch_interruption=True
            engine=wasmtime.Engine(config)
            module=wasmtime.Module.from_file(engine,str(WASM))
            if [(i.module,i.name) for i in module.imports]!=[('seva','call')]:
                raise RuntimeError('Unexpected Vedic runtime imports')
            def clock():
                while True:time.sleep(.1);engine.increment_epoch()
            threading.Thread(target=clock,daemon=True,name='vedic-deadline').start()
            _engine,_module=engine,module
    return _engine,_module

class VedicRuntime:
    def __init__(self,host):
        engine,module=_compiled()
        self.host=host;self.store=wasmtime.Store(engine)
        self.store.set_limits(memory_size=16*1024*1024,table_elements=4096,instances=1,tables=1,memories=1)
        linker=wasmtime.Linker(engine)
        reference=weakref.ref(self)
        def callback(caller,ptr,length):return reference()._call(caller,ptr,length)
        try:
            linker.define_func('seva','call',wasmtime.FuncType([wasmtime.ValType.i32(),wasmtime.ValType.i32()],[wasmtime.ValType.i64()]),callback,access_caller=True)
            self.instance=linker.instantiate(self.store,module)
            self.exports=self.instance.exports(self.store)
        except BaseException:self.store.close();raise
        finally:linker.close()

    def close(self):self.store.close()

    def _call(self,caller,ptr,length):
        memory=caller.get('memory')
        try:
            if length<0 or length>65536:raise ValueError('Host request limit exceeded')
            request=json.loads(bytes(memory.read(caller,ptr,ptr+length)))
            reply={'value':self.host(request['op'],request['args'])}
        except Exception as error:
            reply={'error':str(error)[:2048]}
        encoded=json.dumps(reply,ensure_ascii=False,allow_nan=False).encode()
        if len(encoded)>262144:encoded=b'{"error":"Host response limit exceeded"}'
        dest=caller.get('alloc')(caller,len(encoded));memory.write(caller,encoded,dest)
        return (len(encoded)<<32)|dest

    def invoke(self,method,request):
        encoded=json.dumps(request,ensure_ascii=False,allow_nan=False).encode()
        if len(encoded)>262144:raise ValueError('Runtime input limit exceeded')
        self.store.set_fuel(50_000_000);self.store.set_epoch_deadline(20)
        ptr=self.exports['alloc'](self.store,len(encoded))
        try:
            self.exports['memory'].write(self.store,encoded,ptr)
            packed=self.exports[method](self.store,ptr,len(encoded))
            result_ptr,result_len=packed&0xffffffff,packed>>32
            if result_len>1048576:raise ValueError('Debug result limit exceeded')
            try:return json.loads(bytes(self.exports['memory'].read(self.store,result_ptr,result_ptr+result_len)))
            finally:self.exports['free'](self.store,result_ptr,result_len)
        except wasmtime.Trap as error:
            reason=str(error).splitlines()[-1][:256]
            return {'state':'error','logs':[{'level':'error','message':'Execution stopped: '+reason}]}
        finally:
            try:self.exports['free'](self.store,ptr,len(encoded))
            except wasmtime.Trap:pass
