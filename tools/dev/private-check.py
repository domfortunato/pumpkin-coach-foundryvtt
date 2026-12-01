#!/usr/bin/env python3
"""
Private-infrastructure check: refuses changes and commit messages that name the maintainer's
servers, network or machine.

This repository is public and must hold no private infrastructure (CLAUDE.md, first paragraph):
no IP addresses, hostnames, box or VM numbers, SSH or fleet commands, private URLs or local paths.
This check looks for them in what is about to be committed or pushed, commit messages included,
and fails when it finds one. A match is printed to this terminal only.

Two kinds of match:
  - patterns anyone may read (they name nothing): private IPv4 addresses, container and VM
    numbers ("CT 123", "VM 200"), probe-run ids (20260101T120000Z), local and server paths
    (a Windows user folder, /home/<user>/, /mnt/pve/, /srv/), SSH and Proxmox commands, the
    maintainer's ops scripts, hosts under private suffixes (.lan, .local, .internal);
  - names (the maintainer's nodes, hosts, domains, account names), from a list kept OUTSIDE the
    repository, one per line, matched as whole words in any case. Not even hashes of them are
    tracked: a short word's hash is undone by trying a word list. The list's path is
    $PUMPKIN_PRIVATE_NAMES, else ~/.config/pumpkin-coach/private-names.txt; without it only the
    patterns are checked, and the check says so.

Known, allowed matches are listed in tools/dev/private-check.allow by a hash, as the book check's
are. Adding to that list needs the maintainer's say-so.

Usage (python 3):
  python tools/dev/private-check.py --staged      what `git commit` would record (pre-commit hook)
  python tools/dev/private-check.py --worktree    every change since HEAD, untracked files too
  python tools/dev/private-check.py --unpushed    every commit on no remote branch, messages too
  python tools/dev/private-check.py --pre-push    the commits a push sends, messages too (hook stdin)
  python tools/dev/private-check.py --text FILE   a text file, "-" for stdin (a commit message)
  python tools/dev/private-check.py --all         every tracked file, whole, and every commit message
Exit 0 clean, 1 private infrastructure found, 2 the check could not run.
"""
import hashlib
import io
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ALLOW = os.path.join(ROOT, 'tools', 'dev', 'private-check.allow')
NAMES = os.environ.get('PUMPKIN_PRIVATE_NAMES') or os.path.join(os.path.expanduser('~'), '.config', 'pumpkin-coach', 'private-names.txt')
# This file and its allow list name the patterns themselves; the lockfile is npm's.
SKIP_PATHS = ('reference/', 'tools/dev/private-check.py', 'tools/dev/private-check.allow', 'package-lock.json')
TEXT_EXT = ('.mjs', '.js', '.json', '.hbs', '.css', '.md', '.txt', '.html', '.yml', '.yaml', '.py', '.sh', '.gitignore', '.gitattributes')

OCTET = r'(?:25[0-5]|2[0-4]\d|1?\d?\d)'
PATTERNS = [
    ('ip', re.compile(rf'(?<![\d.])(?:10\.{OCTET}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.{OCTET}\.{OCTET}(?![\d.]*\d)')),
    ('box', re.compile(r'\b(?:CT|VM|LXC|vmid)[ #-]?\d{3,4}\b', re.I)),
    ('run-id', re.compile(r'\b20\d{6}T\d{6}Z\b')),
    ('path', re.compile(r'(?i)\b[a-z]:[\\/]+(?:users|documents and settings)[\\/]|(?<![\w.])/c/users/|/home/[a-z_][\w-]*/|/mnt/pve\b|/srv/[a-z]|/etc/pve\b')),
    ('command', re.compile(r'\bssh\s+(?:-\S+\s+)*[\w.-]+@[\w.-]+|\bpct\s+(?:exec|push|pull|enter|snapshot|rollback|start|stop)\b|\bqm\s+(?:start|stop|snapshot|rollback)\b')),
    ('ops-script', re.compile(r'\b(?:fleet-runner|fleet-run|fleet-baseline|deploy-system|setup-conductor|audit-pack-drift)\.sh\b')),
    ('private-host', re.compile(r'\b[\w-]+(?:\.[\w-]+)*\.(?:lan|local|internal|home\.arpa)\b(?!\.)')),
]


def norm(s):
    return re.sub(r'\s+', ' ', s).strip().lower()


def key(kind, text):
    return hashlib.sha1(f'{kind}:{norm(text)}'.encode('utf-8')).hexdigest()[:16]


def git(*args):
    return subprocess.run(['git', *args], cwd=ROOT, capture_output=True, check=True).stdout


def load_names():
    if not os.path.exists(NAMES):
        return None
    names = []
    for line in io.open(NAMES, encoding='utf-8'):
        n = line.split('#', 1)[0].strip()
        if n:
            names.append(n)
    if not names:
        return None
    alts = sorted({re.escape(n) for n in names}, key=len, reverse=True)
    return re.compile(r'(?<![A-Za-z0-9])(' + '|'.join(alts) + r')(?![A-Za-z0-9])', re.I)


def matches(line, names_re):
    found = [(kind, m.group(0)) for kind, rx in PATTERNS for m in rx.finditer(line)]
    if names_re:
        found += [('name', m.group(1)) for m in names_re.finditer(line)]
    return found


# --------------------------------------------------------------------------------------------
# What to check, as (where, line number or None, text)
# --------------------------------------------------------------------------------------------

def checked(path):
    return path and not path.startswith(SKIP_PATHS) and (path.lower().endswith(TEXT_EXT) or '.' not in os.path.basename(path))


def added_lines(diff):
    path, line = None, 0
    for raw in diff.decode('utf-8', errors='replace').splitlines():
        if raw.startswith('+++ '):
            path = raw[6:] if raw.startswith('+++ b/') else None
        elif raw.startswith('@@'):
            m = re.search(r'\+(\d+)', raw)
            line = int(m.group(1)) if m else 0
        elif raw.startswith('+') and not raw.startswith('+++'):
            if checked(path):
                yield path, line, raw[1:]
            line += 1
        elif not raw.startswith('-'):
            line += 1


def whole_files(paths):
    for p in paths:
        if not checked(p):
            continue
        try:
            text = io.open(os.path.join(ROOT, p), encoding='utf-8').read()
        except (OSError, UnicodeDecodeError):
            continue
        for i, l in enumerate(text.splitlines(), 1):
            yield p, i, l


def messages(revs):
    for rev in revs:
        body = git('log', '-1', '--format=%B', rev).decode('utf-8', errors='replace')
        for i, l in enumerate(body.splitlines(), 1):
            yield f'(message {rev[:7]})', i, l


def from_commits(revs):
    for rev in revs:
        yield from added_lines(git('show', '--format=', '-U0', '--no-color', '--no-ext-diff', rev))
    yield from messages(revs)


def unpushed():
    return git('rev-list', '--reverse', 'HEAD', '--not', '--remotes').decode().split()


def pre_push(stdin):
    revs = []
    for line in stdin.splitlines():
        parts = line.split()
        if len(parts) != 4 or set(parts[1]) == {'0'}:
            continue
        local, remote = parts[1], parts[3]
        rng = [local, '--not', '--remotes'] if set(remote) == {'0'} else [f'{remote}..{local}']
        try:
            revs += git('rev-list', '--reverse', *rng).decode().split()
        except subprocess.CalledProcessError:
            revs += git('rev-list', '--reverse', local, '--not', '--remotes').decode().split()
    return revs


def lines_for(mode, arg):
    if mode == '--staged':
        return added_lines(git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff'))
    if mode == '--worktree':
        tracked = added_lines(git('diff', 'HEAD', '-U0', '--no-color', '--no-ext-diff'))
        untracked = whole_files(git('ls-files', '--others', '--exclude-standard').decode().split('\n'))
        return (x for gen in (tracked, untracked) for x in gen)
    if mode == '--unpushed':
        return from_commits(unpushed())
    if mode == '--pre-push':
        return from_commits(pre_push(sys.stdin.read()))
    if mode == '--text':
        text = sys.stdin.read() if arg == '-' else io.open(arg, encoding='utf-8', errors='replace').read()
        # A commit message file: git's own comment lines are not part of it.
        return (('(text)', i, l) for i, l in enumerate(text.splitlines(), 1) if not l.startswith('#'))
    if mode == '--all':
        files = whole_files(git('ls-files').decode().split('\n'))
        return (x for gen in (files, messages(git('rev-list', 'HEAD').decode().split())) for x in gen)
    raise SystemExit(__doc__)


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    mode, arg = argv[1], (argv[2] if len(argv) > 2 else None)
    names_re = load_names()
    if names_re is None:
        print('private-check: no private names list (see the docstring); checking the patterns only.', file=sys.stderr)
    allowed = set()
    if os.path.exists(ALLOW):
        for l in io.open(ALLOW, encoding='utf-8'):
            l = l.split('#', 1)[0].strip()
            if l:
                allowed.add(l)
    hits = []
    seen = set()
    for where, line, text in lines_for(mode, arg):
        for kind, m in matches(text, names_re):
            k = key(kind, m)
            if k in allowed or (where, line, k) in seen:
                continue
            seen.add((where, line, k))
            hits.append((where, line, kind, m))
    if not hits:
        return 0
    print('private-check: private infrastructure found (terminal only; never copy it anywhere public):', file=sys.stderr)
    for where, line, kind, m in hits:
        print(f'  {where}:{line}  [{kind}] {m}', file=sys.stderr)
    print('Take it out: the repository is public. Box numbers, hosts, IPs, run ids, paths and server '
          'commands belong in the maintainer\'s private notes. If a match is not private, ask the '
          'maintainer before allowing it.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv))
    except subprocess.CalledProcessError as err:
        print(f'private-check: git failed ({err}); refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
