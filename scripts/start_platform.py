"""Supervise the Bhash application and its private Vedic capability host."""
import os
from pathlib import Path
import secrets
import signal
import subprocess
import sys
import time
import urllib.request

def main():
    args=sys.argv[1:];root=Path(__file__).resolve().parents[1]
    jar=os.environ.get('SEVA_TEST_JAR',str(root/'seva.jar'))
    env=dict(os.environ)
    if any(arg.startswith('--init-user=') for arg in args):
        env.pop('SEVA_EXTENSION_URL',None)
        return subprocess.call(['java','-jar',jar,*args],env=env)
    db=next((arg.split('=',1)[1] for arg in args if arg.startswith('--db=')),'data/seva.db')
    Path(db).resolve().parent.mkdir(parents=True,exist_ok=True)
    port=int(env.get('SEVA_EXTENSION_PORT','8091'));token=secrets.token_urlsafe(32)
    env['SEVA_EXTENSION_TOKEN']=token;env['SEVA_EXTENSION_URL']=f'http://127.0.0.1:{port}/rpc'
    service=subprocess.Popen([sys.executable,'-m','extensions.http_server','--db',db,'--port',str(port)],cwd=root,env=env)
    app=None
    def shutdown(*_):raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM,shutdown);signal.signal(signal.SIGINT,shutdown)
    try:
        for _ in range(100):
            if service.poll() is not None:raise RuntimeError('Extension host exited')
            try:
                request=urllib.request.Request(f'http://127.0.0.1:{port}/health',headers={'Authorization':'Bearer '+token})
                with urllib.request.urlopen(request,timeout=.3) as response:
                    if response.status==200:break
            except OSError:time.sleep(.1)
        else:raise RuntimeError('Extension host did not become ready')
        app=subprocess.Popen(['java','-jar',jar,*args],cwd=root,env=env)
        while app.poll() is None and service.poll() is None:time.sleep(.1)
        return app.returncode if app.poll() is not None else 1
    except KeyboardInterrupt:return 0
    finally:
        for child in [app,service]:
            if child is not None and child.poll() is None:
                child.terminate()
                try:child.wait(timeout=10)
                except subprocess.TimeoutExpired:child.kill();child.wait()

if __name__=='__main__':sys.exit(main())
