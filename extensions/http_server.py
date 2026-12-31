"""Loopback-only RPC boundary; the opaque token is never exposed to Vedic code."""
import argparse
from datetime import datetime,timedelta,timezone
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from .data import PlatformError,actor,bump,connect,encoded,fail,stamp
from .engine import RuleEngine
from .service import Platform,record
from .workflows import job_rule,job_receipt

def failure(db,who,body):
    runs=body.get('runs',[])
    if not runs:runs=[{'rule_id':None,'version':None,'details':{'logs':[{'level':'error','message':str(body.get('message','Operation failed'))[:2048]}]}}]
    db.execute('BEGIN IMMEDIATE')
    try:
        for run in runs[:32]:
            details=encoded(run.get('details',{}))
            if len(details.encode())>262144:details=encoded({'logs':[{'level':'error','message':'Trace exceeded storage limit'}]})
            db.execute('INSERT INTO ext_runs VALUES (?,?,?,?,?,?,?,?,?)',(str(uuid.uuid4()),run.get('rule_id'),run.get('version'),who,body.get('table',''),str(body.get('record_id','')),'error',details,stamp()))
        db.execute('COMMIT')
    except BaseException:db.execute('ROLLBACK');raise

def worker(platform):
    while not platform.stop.wait(1):
        platform.reap();db=None;job=None;engine=None
        try:
            db=connect(platform.path)
            if not db.execute("SELECT 1 FROM sqlite_master WHERE name='ext_jobs'").fetchone():continue
            now=stamp();db.execute('BEGIN IMMEDIATE')
            db.execute("UPDATE ext_jobs SET state='pending',lease=NULL WHERE state='running' AND lease<?",(now,))
            job=db.execute("SELECT * FROM ext_jobs WHERE state='pending' AND available<=? ORDER BY created LIMIT 1",(now,)).fetchone()
            if not job:db.execute('COMMIT');continue
            job=dict(job)
            lease=(datetime.now(timezone.utc)+timedelta(seconds=30)).isoformat(timespec='milliseconds').replace('+00:00','Z')
            db.execute("UPDATE ext_jobs SET state='running',attempts=attempts+1,lease=? WHERE id=?",(lease,job['id']));db.execute('COMMIT')
            db.execute('BEGIN IMMEDIATE');actor(db,job['actor'])
            payload=json.loads(job['payload'])
            if job['rule_id'].startswith('flow:'):rule=job_rule(db,job,payload)
            else:
                rule_row=db.execute('SELECT v.definition,r.enabled FROM ext_versions v JOIN ext_rules r ON r.id=v.rule_id WHERE v.rule_id=? AND v.version=?',(job['rule_id'],job['version'])).fetchone()
                if not rule_row or not rule_row['enabled']:
                    db.execute("UPDATE ext_jobs SET state='cancelled',error='Rule paused' WHERE id=?",(job['id'],));db.execute('COMMIT');continue
                rule=json.loads(rule_row['definition']);rule['version']=job['version']
            if payload['current'].get('id') and payload['operation']!='delete':record(db,job['actor'],payload['table'],payload['current']['id'])
            engine=RuleEngine(db,job['actor']);engine.async_depth=payload.get('async_depth',1);original=payload['current'];result=engine.evaluate(rule,original,payload['previous'])
            if result!=original:fail('Async after-rule current is read-only; use CRUD capabilities')
            engine.persist_runs(payload['table'],original)
            db.execute("UPDATE ext_jobs SET state='succeeded',lease=NULL,error=NULL WHERE id=?",(job['id'],));job_receipt(db,job,'succeeded');bump(db);db.execute('COMMIT')
        except Exception as error:
            if db is not None:
                if db.in_transaction:db.execute('ROLLBACK')
                if job is not None:
                    try:
                        retry=isinstance(error,sqlite3.OperationalError) and job['attempts']<2
                        available=(datetime.now(timezone.utc)+timedelta(seconds=2**(job['attempts']+1))).isoformat(timespec='milliseconds').replace('+00:00','Z')
                        db.execute('BEGIN IMMEDIATE')
                        db.execute('UPDATE ext_jobs SET state=?,available=?,lease=NULL,error=? WHERE id=?',('pending' if retry else 'failed',available,str(error)[:2048],job['id']));job_receipt(db,job,'queued' if retry else 'failed');db.execute('COMMIT')
                        failure(db,job['actor'],{'table':json.loads(job['payload']).get('table',''),'message':str(error),'runs':engine.runs if engine else []})
                    except Exception:pass
        finally:
            if db is not None:db.close()

def serve(path,port,token):
    if len(token)<32:raise ValueError('A private RPC token is required')
    platform=Platform(path)
    class Handler(BaseHTTPRequestHandler):
        protocol_version='HTTP/1.0'
        def reply(self,status,body):
            data=encoded(body).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
        def authorized(self):return secrets.compare_digest(self.headers.get('Authorization',''),'Bearer '+token)
        def do_GET(self):
            if not self.authorized():self.reply(403,{'message':'Forbidden'});return
            self.reply(200 if self.path=='/health' else 404,{'ok':self.path=='/health'})
        def do_POST(self):
            if self.path!='/rpc' or not self.authorized():self.reply(403,{'message':'Forbidden'});return
            db=None;request={}
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 1<=length<=4194304:fail('Request body limit exceeded',413)
                request=json.loads(self.rfile.read(length));action=request.get('action');body=request.get('body',{});who=request.get('actor','')
                if not isinstance(body,dict):fail('An object body is required')
                if action=='bootstrap':platform.bootstrap();self.reply(200,{'ready':True});return
                db=connect(path)
                if action in ['hook_before','hook_after']:
                    db.execute('BEGIN')
                    try:result=platform.before(db,who,body) if action=='hook_before' else platform.after(db,who,body)
                    finally:db.execute('ROLLBACK')
                elif action=='failed':failure(db,who,body);result={'recorded':True}
                elif action=='flow_validate':result=platform.validate_workflow(db,who,body)
                elif action=='api':result=platform.api(db,who,request['method'],request['path'],body)
                else:fail('Unknown RPC action',404)
                self.reply(200,result)
            except PlatformError as error:
                if db is not None and db.in_transaction:db.execute('ROLLBACK')
                if db is not None and request.get('action')=='api' and getattr(error,'runs',[]):
                    try:failure(db,request.get('actor',''),{'message':str(error),'runs':error.runs})
                    except Exception:pass
                self.reply(error.status,{'message':str(error),'code':error.code,'runs':getattr(error,'runs',[])})
            except (ValueError,TypeError,KeyError):self.reply(422,{'message':'Invalid extension request','code':'INVALID_REQUEST'})
            except sqlite3.IntegrityError:self.reply(409,{'message':'Data conflicts with the schema','code':'SCHEMA_CONFLICT'})
            except Exception:self.reply(503,{'message':'Extension service could not complete the request','code':'SERVICE_ERROR'})
            finally:
                if db is not None:db.close()
        def log_message(self,*args):pass
    server=ThreadingHTTPServer(('127.0.0.1',port),Handler);server.daemon_threads=True
    threading.Thread(target=worker,args=(platform,),daemon=True,name='vedic-jobs').start()
    try:server.serve_forever()
    finally:platform.stop.set();server.server_close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--db',required=True);parser.add_argument('--port',type=int,default=8091)
    args=parser.parse_args();serve(args.db,args.port,os.environ.get('SEVA_EXTENSION_TOKEN',''))
