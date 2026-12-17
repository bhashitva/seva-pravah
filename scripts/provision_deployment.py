"""Provision the first admin via SSH stdin; save credentials only in ignored local data/."""
from pathlib import Path
import secrets
import subprocess

root=Path(__file__).resolve().parents[1]
password=secrets.token_urlsafe(24)
script='''set -eu
cd /opt/seva-flow
export BHASH_INITIAL_PASSWORD='''+password+'''
docker compose -p seva-flow run --rm -T --interactive=false -e BHASH_INITIAL_PASSWORD seva-flow --db=/data/seva.db --init-user=manoj --role=admin
unset BHASH_INITIAL_PASSWORD
docker compose -p seva-flow up -d
'''
reply=subprocess.run(['ssh','-T','-i',str(root/'.tooling/ssh/seva-deploy'),'-o','BatchMode=yes','-o','UserKnownHostsFile='+str(root/'.tooling/ssh/known_hosts'),'root@2.24.100.88','bash','-s'],input=script.encode(),capture_output=True)
if reply.returncode:
    print(reply.stdout.decode(errors='replace'))
    print(reply.stderr.decode(errors='replace'))
    raise SystemExit(reply.returncode)
access=root/'data/admin-access.txt'
access.parent.mkdir(exist_ok=True)
access.write_text('Seva Flow administrator\nURL: https://itsm.bhashitva.org\nUsername: manoj\nPassword: '+password+'\n\nKeep this file private. It is excluded from Git and deployment archives.\n',encoding='utf-8')
print('Administrator created and service started. Credentials saved in data/admin-access.txt (not printed).')
