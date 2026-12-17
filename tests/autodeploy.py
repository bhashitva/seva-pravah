"""Test deployment control flow in Bash with isolated fake Git/Docker/HTTP commands.

Run on Linux: python3 tests/autodeploy.py. No real containers or services change.
"""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
REVISION = 'a' * 40
STUB = r'''#!/usr/bin/env python3
import io, os, pathlib, sys, tarfile
name=pathlib.Path(sys.argv[0]).name
args=sys.argv[1:]
state=pathlib.Path(os.environ['SEVA_DEPLOY_STATE'])
scenario=os.environ['SCENARIO']
if name=='git':
    if args[0]=='init': pathlib.Path(args[-1]).mkdir(parents=True,exist_ok=True)
    elif 'rev-parse' in args: print('a'*40)
    elif 'archive' in args:
        with tarfile.open(fileobj=sys.stdout.buffer,mode='w|'): pass
elif name=='docker':
    with (state/'calls').open('a') as f: f.write(' '.join(args)+' image='+os.environ.get('SEVA_IMAGE','')+'\n')
    if args[0]=='build' and scenario=='build': sys.exit(1)
    if args[0]=='run': print('candidate')
    if args[0]=='ps': print('current-container')
    if args[0]=='inspect': print('sha256:previous')
    if args[0]=='compose' and 'up' in args:
        (state/'active-image').write_text(os.environ['SEVA_IMAGE'])
elif name=='curl':
    endpoint=args[-1]
    active=(state/'active-image').read_text() if (state/'active-image').exists() else ''
    if scenario=='candidate' and ':18087/' in endpoint: sys.exit(1)
    if scenario=='rollback' and ':8087/' in endpoint and active.startswith('seva-pravah:'): sys.exit(1)
    print('a'*40 if endpoint.endswith('/version') else 'ok')
elif name=='sleep': pass
'''


class DeploymentControlFlow(unittest.TestCase):
    def run_case(self, scenario):
        temporary = tempfile.TemporaryDirectory(prefix='seva-deploy-test-')
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        state = root/'state'
        state.mkdir()
        binary = root/'bin'
        binary.mkdir()
        for name in ['git','docker','curl','sleep']:
            script=binary/name
            script.write_text(STUB)
            script.chmod(0o755)
        env=dict(os.environ,PATH=str(binary)+os.pathsep+os.environ['PATH'],SCENARIO=scenario,
                 SEVA_DEPLOY_STATE=str(state),SEVA_DEPLOY_COMPOSE=str(root/'compose.yaml'),SEVA_CI_GATE=str(root/'gate.py'))
        (root/'gate.py').write_text('import sys; sys.exit(1)' if scenario=='gate' else 'print("CI gate passed")')
        result=subprocess.run(['bash',str(ROOT/'deploy/automatic/deploy.sh')],env=env,capture_output=True,text=True,timeout=20)
        return state,env,result

    def test_success_and_noop(self):
        state,env,result=self.run_case('success')
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual((state/'current-revision').read_text().strip(),REVISION)
        self.assertEqual((state/'previous-image').read_text().strip(),'sha256:previous')
        before=(state/'calls').read_text()
        again=subprocess.run(['bash',str(ROOT/'deploy/automatic/deploy.sh')],env=env,capture_output=True,text=True,timeout=20)
        self.assertEqual(again.returncode,0)
        self.assertIn('Already deployed',again.stdout)
        self.assertEqual((state/'calls').read_text(),before)

    def test_build_failure_preserves_production(self):
        state,_,result=self.run_case('build')
        self.assertNotEqual(result.returncode,0)
        self.assertNotIn('compose',(state/'calls').read_text())
        self.assertTrue((state/'failed-revision').exists())
        self.assertFalse((state/'current-revision').exists())

    def test_failed_ci_does_not_touch_docker(self):
        state,_,result=self.run_case('gate')
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertIn('not eligible',result.stdout)
        self.assertFalse((state/'calls').exists())
        self.assertFalse((state/'failed-revision').exists())

    def test_candidate_failure_preserves_production(self):
        state,_,result=self.run_case('candidate')
        self.assertNotEqual(result.returncode,0)
        self.assertNotIn('compose',(state/'calls').read_text())
        self.assertIn('rm -f seva-pravah-probe',(state/'calls').read_text())

    def test_production_failure_restores_previous_image(self):
        state,_,result=self.run_case('rollback')
        self.assertNotEqual(result.returncode,0)
        self.assertIn('ROLLED BACK',result.stderr)
        self.assertEqual((state/'active-image').read_text(),'sha256:previous')
        self.assertFalse((state/'current-revision').exists())


if __name__=='__main__':
    unittest.main(verbosity=2)
