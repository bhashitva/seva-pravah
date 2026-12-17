"""Exercise fail-closed deployment admission without a network or credentials."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('gate',Path(__file__).resolve().parents[1]/'deploy/automatic/ci_gate.py')
gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
SHA='a'*40


class Gate(unittest.TestCase):
    def setUp(self):
        self.head={'object':{'sha':SHA}}
        self.prs=[{'merged_at':'2026-12-17','merge_commit_sha':SHA,'base':{'ref':'main','repo':{'full_name':gate.REPOSITORY}}}]
        self.run={'head_sha':SHA,'event':'push','head_branch':'main','path':gate.WORKFLOW,
                  'repository':{'full_name':gate.REPOSITORY},'run_number':1,'run_attempt':1,
                  'status':'completed','conclusion':'success','html_url':'https://github.com/test/run/1'}
        self.runs=[self.run]

    def fetch(self,path):
        if path.startswith('/git/'):return self.head
        if '/pulls?' in path:return self.prs
        return {'workflow_runs':self.runs}

    def blocked(self):
        with self.assertRaises(ValueError):gate.validate(SHA,self.fetch)

    def test_success(self):
        self.assertEqual(gate.validate(SHA,self.fetch),self.run['html_url'])

    def test_no_pr_or_open_pr_or_wrong_base(self):
        for change in ({'merged_at':None},{'merge_commit_sha':'b'*40},{'base':{'ref':'other'}}, {'base':{'ref':'main','repo':{'full_name':'other/repo'}}}):
            original=copy.deepcopy(self.prs[0]);self.prs[0].update(change);self.blocked();self.prs[0]=original
        self.prs=[];self.blocked()

    def test_untrusted_or_incomplete_ci(self):
        for field,value in [('head_sha','b'*40),('event','pull_request'),('head_branch','other'),('path','other.yml'),('repository',{'full_name':'other/repo'}),('status','in_progress'),('conclusion','failure'),('conclusion','cancelled'),('conclusion','skipped')]:
            original=copy.deepcopy(self.run);self.run[field]=value;self.blocked();self.run.clear();self.run.update(original)
        self.runs=[];self.blocked()

    def test_newer_attempt_overrides_old_success(self):
        self.runs.append(dict(self.run,run_attempt=2,status='in_progress',conclusion=None))
        self.blocked()

    def test_superseded_sha(self):
        self.head['object']['sha']='b'*40;self.blocked()

    def test_network_error_is_not_success(self):
        with self.assertRaises(OSError):gate.validate(SHA,lambda path:(_ for _ in ()).throw(OSError('unavailable')))

    def test_invalid_revision(self):
        with self.assertRaises(ValueError):gate.validate('main; echo unsafe',self.fetch)


if __name__=='__main__':unittest.main(verbosity=2)
