"""Fail closed unless this exact main revision has green CI and a merged PR."""
import json
import os
from pathlib import Path
import re
import sys
import urllib.request

REPOSITORY = 'bhashitva/seva-pravah'
WORKFLOW = '.github/workflows/ci.yml'
API = 'https://api.github.com/repos/' + REPOSITORY


def get(path):
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'seva-pravah-ci-gate'}
    if os.environ.get('GITHUB_TOKEN'):
        headers['Authorization'] = 'Bearer ' + os.environ['GITHUB_TOKEN']
    with urllib.request.urlopen(urllib.request.Request(API + path, headers=headers), timeout=30) as response:
        return json.load(response)


def validate(revision, fetch=get):
    if not re.fullmatch('[0-9a-f]{40}', revision):
        raise ValueError('Invalid revision')
    if fetch('/git/ref/heads/main')['object']['sha'] != revision:
        raise ValueError('Revision is no longer main HEAD; superseded release is skipped')
    prs = fetch('/commits/' + revision + '/pulls?per_page=100')
    if not any(pr.get('merged_at') and pr.get('merge_commit_sha') == revision
               and pr.get('base', {}).get('ref') == 'main'
               and pr.get('base', {}).get('repo', {}).get('full_name') == REPOSITORY for pr in prs):
        raise ValueError('Revision must be the merge commit of a merged PR targeting main')
    runs = fetch('/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=' + revision + '&per_page=100')['workflow_runs']
    runs = [run for run in runs if run.get('head_sha') == revision and run.get('event') == 'push'
            and run.get('head_branch') == 'main' and run.get('path') == WORKFLOW
            and run.get('repository', {}).get('full_name') == REPOSITORY]
    if not runs:
        raise ValueError('No main CI run for this revision')
    latest = max(runs, key=lambda run: (run['run_number'], run.get('run_attempt', 1)))
    if latest.get('status') != 'completed' or latest.get('conclusion') != 'success':
        raise ValueError('Latest CI attempt has not succeeded')
    return latest['html_url']


if __name__ == '__main__':
    try:
        print('CI GATE PASSED: ' + validate(sys.argv[1]))
    except Exception as error:
        print('CI GATE BLOCKED: ' + str(error), file=sys.stderr)
        sys.exit(1)
