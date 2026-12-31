import unittest
import gc
import weakref
from extensions.runtime import VedicRuntime

class VedicExecution(unittest.TestCase):
    def test_runtime_releases_host_callbacks_and_memory(self):
        runtime=VedicRuntime(lambda *_:[]);reference=weakref.ref(runtime)
        self.assertEqual(runtime.invoke('start',{'source':'वद("cleanup");','current':{}})['state'],'completed')
        runtime.close();del runtime;gc.collect();self.assertIsNone(reference())
    def test_actual_language_values_host_calls_and_record_changes(self):
        calls=[]
        def host(op,args):calls.append((op,args));return [{'name':'मूल','count':3}]
        result=VedicRuntime(host).invoke('start',{'source':'मान प = खोजो("u_items", [], २); वर्तमान.priority = "1"; वद(प[०].name);','current':{'priority':'3'}})
        self.assertEqual(result['state'],'completed');self.assertEqual(result['snapshot']['current']['priority'],'1')
        self.assertEqual(calls,[('query',['u_items',[],2.0])]);self.assertEqual(result['logs'][0]['message'],'मूल')
    def test_debugger_pauses_and_resumes_without_replaying_host_effects(self):
        calls=[]
        def host(op,args):calls.append(op);return []
        vm=VedicRuntime(host)
        result=vm.invoke('start',{'source':'मान क = २;\nखोजो("u_items");\nवद(क);','current':{},'debug':True})
        self.assertEqual(result['state'],'paused');self.assertEqual(result['snapshot']['line'],1)
        result=vm.invoke('resume',{'mode':'step'})
        self.assertEqual(result['snapshot']['line'],2);self.assertEqual(result['snapshot']['globals']['क'],2)
        result=vm.invoke('resume',{'mode':'step'});self.assertEqual(calls,['query'])
        self.assertEqual(result['state'],'paused');self.assertTrue(result['snapshot']['frames'])
        result=vm.invoke('resume',{'mode':'continue'});self.assertEqual(result['state'],'completed');self.assertEqual(calls,['query'])
    def test_imports_process_exit_and_infinite_loops_do_not_escape_runtime(self):
        vm=VedicRuntime(lambda *_:None)
        result=vm.invoke('validate',{'source':'आवाहन "../../data/admin-access.txt";'})
        self.assertFalse(result['valid'])
        self.assertIn('Imports are disabled',str(result['logs']))
        result=vm.invoke('start',{'source':'निर्गम(०);','current':{}})
        self.assertEqual(result['state'],'error')
        self.assertTrue(vm.invoke('validate',{'source':'पर्यन्त (सत्य) {}'})['valid'])
        result=vm.invoke('start',{'source':'पर्यन्त (सत्य) {}','current':{}})
        self.assertEqual(result['state'],'error')
        self.assertTrue(any('budget' in l['message'] or 'fuel' in l['message'] or 'interrupt' in l['message'] for l in result['logs']))
    def test_runtime_errors_keep_source_frames(self):
        result=VedicRuntime(lambda *_:None).invoke('start',{'source':'मान क = २;\nवद(अपरिभाषित);','current':{}})
        self.assertEqual(result['state'],'error');self.assertTrue(result['logs']);self.assertTrue(result['snapshot']['frames'])

if __name__=='__main__':unittest.main()
