#!/usr/bin/env python3
"""
Private-infrastructure check: refuses changes, commit messages and tag messages that name the
maintainer's servers, network or machine.

This repository is public and must hold no private infrastructure (CLAUDE.md, first paragraph):
no IP addresses, hostnames, box or VM numbers, SSH or fleet commands, private URLs or local paths.
This check looks for them in what is about to be committed or pushed, commit messages and
annotated tags' messages included, and fails when it finds one. A match is printed to this
terminal only.

Two kinds of match:
  - patterns anyone may read (they name nothing): private IPv4 addresses, container and VM
    numbers ("CT 987", "VM 986"), probe-run ids (20260101T120000Z), local and server paths
    (a Windows user folder, /home/<user>/, /mnt/pve/, /srv/), SSH and Proxmox commands, the
    maintainer's ops scripts, hosts under private suffixes (.lan, .local, .internal);
  - names (the maintainer's nodes, hosts, domains, account names), from a list kept OUTSIDE the
    repository, one per line, matched as whole words in any case. Not even hashes of them are
    tracked: a short word's hash is undone by trying a word list. The list's path is
    $PUMPKIN_PRIVATE_NAMES, else ~/.config/pumpkin-coach/private-names.txt; without it only the
    patterns are checked, and the check says so.

Files that are not text are checked too: a compiled or cache file (`__pycache__/`, `.pyc`) is
refused whatever it holds, since Python writes the source's absolute path into it, and every other
binary (pictures, fonts) has its runs of printable characters checked for the same patterns and names.

Known, allowed matches are listed in tools/dev/private-check.allow by a hash, as the book check's
are. Adding to that list needs the maintainer's say-so.

Usage (python 3):
  python tools/dev/private-check.py --staged      what `git commit` would record (pre-commit hook)
  python tools/dev/private-check.py --worktree    every change since HEAD, untracked files too
  python tools/dev/private-check.py --unpushed    every commit on no remote branch, messages too
  python tools/dev/private-check.py --pre-push    the commits a push sends, messages too, and the
                                                  messages of the annotated tags it sends (hook stdin)
  python tools/dev/private-check.py --text FILE   a text file, "-" for stdin (a commit message)
  python tools/dev/private-check.py --all         every tracked file, whole, every commit message
                                                  and every annotated tag's message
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
TEXT_EXT = ('.mjs', '.js', '.json', '.hbs', '.css', '.md', '.txt', '.html', '.svg', '.yml', '.yaml', '.py', '.sh', '.gitignore', '.gitattributes')
# Compiled and cache files carry the absolute path of the source they were made from.
COMPILED = re.compile(r'(?:^|/)__pycache__/|\.py[cod]$', re.I)
# A binary's printable runs: long enough to hold a path or a name, short of noise.
PRINTABLE = re.compile(rb'[\x20-\x7e]{6,}')
# Where a signed tag's signature starts: git takes the last line that opens with one of these.
SIGNATURES = ('-----BEGIN PGP SIGNATURE-----', '-----BEGIN PGP MESSAGE-----', '-----BEGIN SIGNED MESSAGE-----', '-----BEGIN SSH SIGNATURE-----')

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


def files_of(paths, read):
    """Each path's own record (its name; a compiled file is refused by it), then, for a file
    that is not text, the printable runs of its bytes. read(path) gives the bytes, or None."""
    for p in paths:
        if not p or p.startswith(SKIP_PATHS):
            continue
        yield '(path)', 0, p
        if checked(p):
            continue
        data = read(p)
        if not data:
            continue
        for m in PRINTABLE.finditer(data):
            yield p, None, m.group(0).decode('ascii')


def disk(p):
    try:
        with open(os.path.join(ROOT, p), 'rb') as f:
            return f.read()
    except OSError:
        return None


def blob(rev):
    def read(p):
        try:
            return git('show', f'{rev}:{p}')
        except subprocess.CalledProcessError:
            return None
    return read


def changed(*args):
    return git('diff', '--name-only', '--no-renames', '--diff-filter=AM', *args).decode('utf-8', errors='replace').split('\n')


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


def annotation(sha):
    """An annotated tag's message as published: the tag object's header ends at its first blank
    line, and a signed tag's signature is not text anyone wrote."""
    lines = git('cat-file', 'tag', sha).decode('utf-8', errors='replace').partition('\n\n')[2].splitlines()
    starts = [i for i, l in enumerate(lines) if l.startswith(SIGNATURES)]
    return lines[:starts[-1]] if starts else lines


def tag_messages(tags):
    """Each annotated tag's message, from (name, tag object) pairs. A tag's message is as public
    as a commit's, and the commits a push sends do not hold it."""
    for name, sha in tags:
        for i, l in enumerate(annotation(sha), 1):
            yield f'(tag {name})', i, l


def annotated_tags():
    """Every local annotated tag. A lightweight tag is a commit, with no message of its own (its
    commit's message is read with the commits)."""
    out = git('for-each-ref', '--format=%(objecttype) %(objectname) %(refname)', 'refs/tags').decode('utf-8', errors='replace')
    refs = (l.split(' ', 2) for l in out.splitlines() if l)
    return [(ref[len('refs/tags/'):], sha) for kind, sha, ref in refs if kind == 'tag']


def from_commits(revs):
    for rev in revs:
        yield from added_lines(git('show', '--format=', '-U0', '--no-color', '--no-ext-diff', rev))
        names = git('show', '--format=', '--name-only', '--no-renames', '--diff-filter=AM', rev)
        yield from files_of(names.decode('utf-8', errors='replace').split('\n'), blob(rev))
    yield from messages(revs)


def unpushed():
    return git('rev-list', '--reverse', 'HEAD', '--not', '--remotes').decode().split()


def pre_push(stdin):
    """The commits a push sends, and the annotated tags among its refs as (name, tag object). A
    release tag is pushed after its commit is on the remote, so its message is all it adds."""
    revs, tags = [], []
    for line in stdin.splitlines():
        parts = line.split()
        if len(parts) != 4 or set(parts[1]) == {'0'}:
            continue
        local, remote = parts[1], parts[3]
        if git('cat-file', '-t', local).decode().strip() == 'tag':
            tags.append((re.sub(r'^refs/tags/', '', parts[2]), local))
        rng = [local, '--not', '--remotes'] if set(remote) == {'0'} else [f'{remote}..{local}']
        try:
            revs += git('rev-list', '--reverse', *rng).decode().split()
        except subprocess.CalledProcessError:
            revs += git('rev-list', '--reverse', local, '--not', '--remotes').decode().split()
    return revs, tags


def lines_for(mode, arg):
    if mode == '--staged':
        staged = added_lines(git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff'))
        return (x for gen in (staged, files_of(changed('--cached'), blob(''))) for x in gen)
    if mode == '--worktree':
        tracked = added_lines(git('diff', 'HEAD', '-U0', '--no-color', '--no-ext-diff'))
        others = git('ls-files', '--others', '--exclude-standard').decode().split('\n')
        untracked = whole_files(others)
        return (x for gen in (tracked, untracked, files_of(changed('HEAD') + others, disk)) for x in gen)
    if mode == '--unpushed':
        return from_commits(unpushed())
    if mode == '--pre-push':
        revs, tags = pre_push(sys.stdin.read())
        return (x for gen in (from_commits(revs), tag_messages(tags)) for x in gen)
    if mode == '--text':
        text = sys.stdin.read() if arg == '-' else io.open(arg, encoding='utf-8', errors='replace').read()
        # A commit message file: git's own comment lines are not part of it.
        return (('(text)', i, l) for i, l in enumerate(text.splitlines(), 1) if not l.startswith('#'))
    if mode == '--all':
        tracked = git('ls-files').decode().split('\n')
        files = whole_files(tracked)
        commits = messages(git('rev-list', 'HEAD').decode().split())
        return (x for gen in (files, files_of(tracked, disk), commits, tag_messages(annotated_tags())) for x in gen)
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
        found = matches(text, names_re)
        if where == '(path)' and COMPILED.search(text):
            found.append(('compiled', text))
        for kind, m in found:
            k = key(kind, m)
            if k in allowed or (where, line, k) in seen:
                continue
            seen.add((where, line, k))
            hits.append((text if where == '(path)' else where, line, kind, m))
    if not hits:
        return 0
    print('private-check: private infrastructure found (terminal only; never copy it anywhere public):', file=sys.stderr)
    for where, line, kind, m in hits:
        print(f'  {where}' + (f':{line}' if line else '') + f'  [{kind}] {m}', file=sys.stderr)
    print('Take it out: the repository is public. Box numbers, hosts, IPs, run ids, paths and server '
          'commands belong in the maintainer\'s private notes, and compiled files are never tracked. If a match is not private, ask the '
          'maintainer before allowing it.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv))
    except subprocess.CalledProcessError as err:
        print(f'private-check: git failed ({err}); refusing to pass unchecked', file=sys.stderr)
        sys.exit(2)
