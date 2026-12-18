"""Keep exact-revision, health and transport errors fail-closed without real network calls."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import patch
import urllib.error

spec=importlib.util.spec_from_file_location('release',Path(__file__).resolve().parents[1]/'scripts/verify_release.py')
release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)
SHA='a'*40


class ReleaseVerifier(unittest.TestCase):
    def verify(self, values):
        output=io.StringIO()
        with patch.object(release,'read',side_effect=values) as read, patch.object(release.time,'monotonic',side_effect=lambda:2 if read.call_count>=len(values) else 0), patch.object(release.time,'sleep'), contextlib.redirect_stdout(output):
            try:release.verify(SHA,1)
            except TimeoutError:pass
        return output.getvalue(),read

    def test_exact_revision_and_all_health_checks_pass(self):
        output,read=self.verify([SHA,'ok','सेवा प्रवाह','function assignFromQueue'])
        self.assertIn('VERIFIED '+SHA,output)
        self.assertEqual([c.args[0] for c in read.call_args_list],['/version','/health','/','/app.js'])
        self.assertTrue(all(0<c.args[1]<=1 for c in read.call_args_list))

    def test_wrong_release_never_passes(self):
        output,read=self.verify(['b'*40])
        self.assertNotIn('VERIFIED',output);self.assertIn('observed',output)
        self.assertEqual(read.call_count,1)

    def test_unhealthy_or_wrong_content_never_passes(self):
        for values in [[SHA,'not ok'],[SHA,'ok','wrong app'],[SHA,'ok','सेवा प्रवाह','wrong script']]:
            with self.subTest(values=values):
                output,_=self.verify(values)
                self.assertNotIn('VERIFIED',output);self.assertIn('expected application content',output)

    def test_network_error_is_useful_and_never_passes(self):
        output,_=self.verify([ConnectionError('/version: TimeoutError: timed out')])
        self.assertIn('/version: TimeoutError: timed out',output);self.assertNotIn('VERIFIED',output)

    def test_transient_connection_failure_recovers_only_after_full_validation(self):
        output,read=self.verify([ConnectionError('/version: timed out'),SHA,'ok','सेवा प्रवाह','function assignFromQueue'])
        self.assertIn('Waiting for release: ConnectionError',output);self.assertIn('VERIFIED '+SHA,output)
        self.assertEqual([c.args[0] for c in read.call_args_list],['/version','/version','/health','/','/app.js'])

    def test_read_retains_verified_https_and_reports_underlying_reason(self):
        with patch.object(release.urllib.request,'urlopen',side_effect=urllib.error.URLError(TimeoutError('timed out'))) as urlopen:
            with self.assertRaisesRegex(ConnectionError,'/version: TimeoutError: timed out'):
                release.read('/version',3)
            request=urlopen.call_args.args[0]
            self.assertEqual(request.full_url,'https://itsm.bhashitva.org/version')
            self.assertEqual(urlopen.call_args.kwargs,{'timeout':3})
            self.assertIn('seva-pravah',request.get_header('User-agent'))

    def test_invalid_arguments_fail_before_network(self):
        for revision,timeout in [('bad',1),(SHA,0),(SHA,-1)]:
            with patch.object(release,'read') as read,self.assertRaises(ValueError):release.verify(revision,timeout)
            read.assert_not_called()

    def test_http_status_is_preserved_in_failure_message(self):
        error=urllib.error.HTTPError(release.ORIGIN+'/version',503,'Service Unavailable',{},None)
        with patch.object(release.urllib.request,'urlopen',side_effect=error),self.assertRaisesRegex(ConnectionError,'/version: HTTP 503: Service Unavailable'):
            release.read('/version')
